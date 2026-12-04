import JSZip from "jszip";
import { DOMParser, type Document as XmlDocument } from "@xmldom/xmldom";
import type { Result } from "./users";

export const DOCX_MAX_BYTES = 10 * 1024 * 1024;
const MAX_UNCOMPRESSED = 100 * 1024 * 1024; // zip-bomb guard
const MAX_ENTRIES = 2000;

const KINDS = {
  docx: { part: "word/document.xml", name: "Word (.docx)" },
  xlsx: { part: "xl/workbook.xml", name: "Excel (.xlsx)" },
};

/** Opens an uploaded DOCX after the checks in MASTER_PROMPT Section 4: real ZIP signature, size, no macros, zip-bomb limit. */
export const openDocx = (bytes: Uint8Array) => openOoxml(bytes, "docx");

/** The same checks for any Office Open XML upload (DOCX, XLSX). */
export async function openOoxml(bytes: Uint8Array, kind: keyof typeof KINDS): Promise<Result<JSZip>> {
  const { part, name } = KINDS[kind];
  const macro = `Macro-enabled files are not accepted. Save the file as a normal ${name.replace(/.*\(|\)/g, "")}.`;
  if (bytes.length > DOCX_MAX_BYTES) return { ok: false, error: "The file must be 10 MB or smaller." };
  if (!(bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04))
    return { ok: false, error: `This is not a ${name} file.` };
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    return { ok: false, error: `The file is damaged or is not a ${name} file.` };
  }
  const entries = Object.values(zip.files);
  if (entries.length > MAX_ENTRIES) return { ok: false, error: "The file has too many parts." };
  // JSZip keeps the declared uncompressed size of each entry; it is not part of the typed API.
  const total = entries.reduce((s, f) => s + ((f as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0), 0);
  if (total > MAX_UNCOMPRESSED) return { ok: false, error: "The file expands to more than 100 MB and was rejected." };
  if (entries.some((f) => /vbaProject\.bin$/i.test(f.name))) return { ok: false, error: macro };
  const types = await zip.file("[Content_Types].xml")?.async("string");
  if (!types || !zip.file(part)) return { ok: false, error: `This is not a ${name} file.` };
  if (/macroEnabled/i.test(types)) return { ok: false, error: macro };
  return { ok: true, value: zip };
}

export async function readXml(zip: JSZip, path: string): Promise<XmlDocument | null> {
  const s = await zip.file(path)?.async("string");
  return s ? new DOMParser().parseFromString(s, "text/xml") : null;
}

/** Relationship id -> target, for hyperlinks. */
export async function readRels(zip: JSZip, part = "word/_rels/document.xml.rels"): Promise<Map<string, string>> {
  const doc = await readXml(zip, part);
  const m = new Map<string, string>();
  if (!doc) return m;
  const rels = doc.getElementsByTagName("Relationship");
  for (let i = 0; i < rels.length; i++) {
    const r = rels[i];
    m.set(r.getAttribute("Id") ?? "", r.getAttribute("Target") ?? "");
  }
  return m;
}

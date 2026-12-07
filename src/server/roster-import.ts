import ExcelJS from "exceljs";
import { openOoxml } from "./docx-read";
import type { Result } from "./users";

export const ROSTER_MAX_ROWS = 500;
export type RosterRow = { studentNo: string; name: string };
export type ParsedRoster = { rows: RosterRow[]; warnings: string[] };

/** Minimal CSV reader: commas or semicolons, double-quoted fields with "" escapes. */
export function readCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const firstLine = src.split(/\r?\n/, 1)[0] ?? "";
  const sep = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const endCell = () => {
    row.push(cell);
    cell = "";
  };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === sep) endCell();
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      endCell();
      rows.push(row);
      row = [];
    } else cell += c;
  }
  if (cell !== "" || row.length) {
    endCell();
    rows.push(row);
  }
  return rows;
}

/** Cell values only: formulas give their cached result, never the formula text (MASTER_PROMPT Section 9). */
function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "object") {
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    if ("result" in v) return cellText((v as ExcelJS.CellFormulaValue).result as ExcelJS.CellValue);
    if ("richText" in v) return v.richText.map((r) => r.text).join("");
    if ("text" in v) return String(v.text);
    return "";
  }
  return String(v);
}

async function readXlsx(bytes: Uint8Array): Promise<Result<string[][]>> {
  const safe = await openOoxml(bytes, "xlsx");
  if (!safe.ok) return safe;
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  } catch {
    return { ok: false, error: "The Excel file could not be read." };
  }
  const ws = wb.worksheets[0];
  if (!ws) return { ok: false, error: "The Excel file has no sheets." };
  const rows: string[][] = [];
  ws.eachRow({ includeEmpty: true }, (r) => {
    const vals = r.values as ExcelJS.CellValue[]; // 1-based
    rows.push(vals.slice(1).map(cellText));
  });
  return { ok: true, value: rows };
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
const HEAD = {
  // "No." alone is the row number column, not the student number.
  no: (h: string) => /^(studentno|studentnumber|studentid|studno|idno|idnumber|id|sn)$/.test(norm(h)),
  name: (h: string) => /^(name|studentname|fullname|names|nameofstudent|studentsname)$/.test(norm(h)),
  last: (h: string) => /^(lastname|surname|familyname)$/.test(norm(h)),
  first: (h: string) => /^(firstname|givenname)$/.test(norm(h)),
  middle: (h: string) => /^(middlename|middleinitial|mi|middle)$/.test(norm(h)),
};

/** Finds the header row (student number + name, or last + first name) and reads the students under it. */
export function rosterFromRows(rows: string[][]): Result<ParsedRoster> {
  const clean = rows.map((r) => r.map((c) => String(c ?? "").replace(/\s+/g, " ").trim()));
  for (let h = 0; h < Math.min(clean.length, 20); h++) {
    const head = clean[h];
    const col = (f: (s: string) => boolean) => head.findIndex(f);
    const no = col(HEAD.no);
    const name = col(HEAD.name);
    const last = col(HEAD.last);
    const first = col(HEAD.first);
    const middle = col(HEAD.middle);
    if (no < 0 || (name < 0 && (last < 0 || first < 0))) continue;

    const out: RosterRow[] = [];
    const warnings: string[] = [];
    const seen = new Set<string>();
    for (let i = h + 1; i < clean.length; i++) {
      const r = clean[i];
      const line = i + 1;
      const studentNo = (r[no] ?? "").replace(/\s/g, "");
      const full =
        name >= 0
          ? (r[name] ?? "")
          : [r[last], [r[first], middle >= 0 ? r[middle] : ""].filter(Boolean).join(" ")].filter(Boolean).join(", ");
      if (!studentNo && !full) continue;
      if (!studentNo || !full) {
        warnings.push(`Row ${line}: missing ${studentNo ? "name" : "student number"}; skipped.`);
        continue;
      }
      if (studentNo.length > 30 || full.length > 150) {
        warnings.push(`Row ${line}: value too long; skipped.`);
        continue;
      }
      if (seen.has(studentNo)) {
        warnings.push(`Row ${line}: student number ${studentNo} appears twice; the second row was skipped.`);
        continue;
      }
      seen.add(studentNo);
      out.push({ studentNo, name: full });
    }
    if (out.length > ROSTER_MAX_ROWS) return { ok: false, error: `The file has more than ${ROSTER_MAX_ROWS} students.` };
    if (!out.length) return { ok: false, error: "No students were found under the header row." };
    return { ok: true, value: { rows: out, warnings } };
  }
  return {
    ok: false,
    error: 'No header row found. The file needs a "Student No." column and a "Name" column (or "Last Name" and "First Name").',
  };
}

/** Reads an uploaded table: .xlsx (first sheet, values only) or .csv, after the upload safety checks. */
export async function readTable(bytes: Uint8Array, fileName: string): Promise<Result<string[][]>> {
  if (/\.xlsx$/i.test(fileName)) return readXlsx(bytes);
  if (/\.csv$/i.test(fileName)) {
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) return { ok: false, error: "This file is not a CSV file." };
    return { ok: true, value: readCsv(new TextDecoder("utf-8").decode(bytes)) };
  }
  return { ok: false, error: "Upload an Excel (.xlsx) or CSV (.csv) file. Old .xls files: save them as .xlsx first." };
}

/** Reads an uploaded roster: .xlsx (first sheet) or .csv. */
export async function parseRoster(bytes: Uint8Array, fileName: string): Promise<Result<ParsedRoster>> {
  const t = await readTable(bytes, fileName);
  return t.ok ? rosterFromRows(t.value) : t;
}

/** Index of the student-number column in a header row, or -1. */
export const studentNoColumn = (head: string[]) => head.findIndex((h) => HEAD.no(String(h ?? "").trim()));

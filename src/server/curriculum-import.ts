import type { Element as XmlElement } from "@xmldom/xmldom";
import { MAP_LEVELS } from "@/db/schema";
import { openDocx, readRels, readXml } from "./docx-read";
import type { Result } from "./users";

export type MapLevel = (typeof MAP_LEVELS)[number];
export type ParsedCourse = {
  yearGroup: string;
  code: string;
  title: string;
  levels: Record<string, MapLevel>; // SO number -> level
  syllabusUrl: string | null;
  wlapUrl: string | null;
  labManualUrl: string | null;
};
export type ParsedMap = { soNumbers: number[]; courses: ParsedCourse[]; names: string[]; warnings: string[] };

const W = "w:";
const kids = (el: XmlElement, tag: string) => {
  const out: XmlElement[] = [];
  for (let n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 1 && (n as XmlElement).nodeName === tag) out.push(n as XmlElement);
  return out;
};
const first = (el: XmlElement, tag: string) => el.getElementsByTagName(tag)[0] as XmlElement | undefined;
const squash = (s: string) => s.replace(/\s+/g, " ").trim();

function paraText(p: XmlElement) {
  let s = "";
  const ts = p.getElementsByTagName(W + "t");
  for (let i = 0; i < ts.length; i++) s += ts[i].textContent ?? "";
  return s;
}

function cellText(tc: XmlElement) {
  return kids(tc, W + "p").map(paraText).join("\n");
}

function cellLink(tc: XmlElement, rels: Map<string, string>): string | null {
  const h = first(tc, W + "hyperlink");
  const id = h?.getAttribute("r:id");
  if (id && rels.get(id)) return rels.get(id)!;
  const instr = tc.getElementsByTagName(W + "instrText");
  for (let i = 0; i < instr.length; i++) {
    const m = /HYPERLINK\s+"([^"]+)"/.exec(instr[i].textContent ?? "");
    if (m) return m[1];
  }
  return null;
}

type Cell = { text: string; link: string | null };

/** Reads the first table cell by cell, following merged cells (gridSpan, vMerge) the way Word shows them. */
function readGrid(tbl: XmlElement, rels: Map<string, string>): Cell[][] {
  const grid: Cell[][] = [];
  for (const tr of kids(tbl, W + "tr")) {
    const row: Cell[] = [];
    for (const tc of kids(tr, W + "tc")) {
      const pr = first(tc, W + "tcPr");
      const span = Number(pr && first(pr, W + "gridSpan")?.getAttribute("w:val")) || 1;
      const vm = pr && first(pr, W + "vMerge");
      const col = row.length;
      const cont = vm && (vm.getAttribute("w:val") ?? "") !== "restart";
      const cell = cont && grid.length ? grid[grid.length - 1][col] ?? { text: "", link: null } : { text: cellText(tc), link: cellLink(tc, rels) };
      for (let i = 0; i < span; i++) row.push(cell);
    }
    grid.push(row);
  }
  return grid;
}

export async function parseCurriculumMapDocx(bytes: Uint8Array): Promise<Result<ParsedMap>> {
  const z = await openDocx(bytes);
  if (!z.ok) return z;
  const doc = await readXml(z.value, "word/document.xml");
  const body = doc && (first(doc.documentElement as unknown as XmlElement, W + "body"));
  const tbl = body && kids(body, W + "tbl")[0];
  if (!body || !tbl) return { ok: false, error: "No table was found in the document." };
  const grid = readGrid(tbl, await readRels(z.value));

  const header = grid.findIndex((r) => /^year level$/i.test(squash(r[0]?.text ?? "")));
  if (header < 0 || !/course/i.test(grid[header][1]?.text ?? ""))
    return { ok: false, error: "This does not look like the curriculum map: the table must start with “Year Level” and “Courses” columns." };
  const sub = grid[header + 1] ?? [];
  const soCols = sub.map((c, i) => ({ i, n: Number(squash(c.text)) })).filter((x) => Number.isInteger(x.n) && x.n > 0 && x.i > 1);
  if (!soCols.length) return { ok: false, error: "The Student Outcome numbers (1, 2, 3, …) were not found under the header." };
  const colOf = (re: RegExp) => grid[header].findIndex((c, i) => i > 1 && re.test(c.text));
  const [syl, wlap, lab] = [colOf(/syllab/i), colOf(/wlap/i), colOf(/lab\s*manual/i)];

  const warnings: string[] = [];
  const courses: ParsedCourse[] = [];
  let group = "";
  for (const [ri, r] of grid.entries()) {
    if (ri <= header + 1) continue;
    const course = squash(r[1]?.text ?? "");
    if (!course) continue;
    group = squash(r[0]?.text ?? "") || group; // a blank Year Level cell belongs to the group above
    const m = /^([A-Z]{2,5})\s*(\d{3}[A-Z]?)\s+(.+)$/.exec(course);
    if (!m) {
      warnings.push(`Row ${ri + 1}: “${course}” has no course code and was skipped.`);
      continue;
    }
    const code = `${m[1]} ${m[2]}`;
    if (courses.some((c) => c.code === code)) {
      warnings.push(`Row ${ri + 1}: ${code} appears twice; the second row was skipped.`);
      continue;
    }
    const levels: Record<string, MapLevel> = {};
    for (const { i, n } of soCols) {
      const v = squash(r[i]?.text ?? "").toUpperCase();
      if (!v) continue;
      if ((MAP_LEVELS as readonly string[]).includes(v)) levels[n] = v as MapLevel;
      else warnings.push(`${code}, SO ${n}: “${v}” is not I, E or D and was ignored.`);
    }
    const link = (i: number) => (i >= 0 ? r[i]?.link ?? null : null);
    courses.push({ yearGroup: group || "Unassigned", code, title: squash(m[3]), levels, syllabusUrl: link(syl), wlapUrl: link(wlap), labManualUrl: link(lab) });
  }

  // Lines after the table, except the legend, are the names listed under the map.
  const names: string[] = [];
  let after = false;
  for (let n = body.firstChild; n; n = n.nextSibling) {
    if (n === tbl) after = true;
    else if (after && n.nodeName === W + "p") {
      const t = squash(paraText(n as XmlElement));
      if (t && !/^legend\b/i.test(t) && !/^[IED]\s*[-–]\s*\w/.test(t)) names.push(t);
    }
  }
  return { ok: true, value: { soNumbers: soCols.map((c) => c.n), courses, names, warnings } };
}

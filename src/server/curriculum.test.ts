import { existsSync, readFileSync } from "node:fs";
import JSZip from "jszip";
import { beforeEach, describe, expect, it } from "vitest";
import { testDb } from "@/test/db";
import type { DB } from "@/db";
import { OUTCOMES } from "@/db/seed-data/outcomes";
import { createUser } from "./users";
import { seedOutcomes } from "./outcomes";
import { getSettings } from "./settings";
import { openDocx } from "./docx-read";
import { parseCurriculumMapDocx } from "./curriculum-import";
import { buildCurriculumMapDocx } from "./curriculum-export";
import { applyCurriculumImport, getCurriculum, saveCourse, saveMapLevels, saveMapNames, SO_PLACEHOLDER } from "./curriculum";
import { listOutcomes } from "./outcomes";
import { listPrograms, saveProgram } from "./programs";

const SAMPLE = {
  courses: [
    { yearGroup: "1st Year, 1st Sem", code: "CITE 001", title: "Introduction to Computing", levels: { "1": "I", "2": "I" }, syllabusUrl: "https://example.edu/syl/1", wlapUrl: "https://example.edu/wlap/1", labManualUrl: null },
    { yearGroup: "1st Year, 1st Sem", code: "CITE 002", title: "Computer Programming 1", levels: { "1": "I" }, syllabusUrl: "javascript:alert(1)", wlapUrl: null, labManualUrl: null },
    { yearGroup: "Elective Track 2", code: "CBS 404A", title: "Cyber Threat Analysis and Modelling", levels: { "2": "D", "4": "D", "6": "D" }, syllabusUrl: null, wlapUrl: null, labManualUrl: "https://example.edu/lab/404" },
  ],
  names: ["SAMPLE FACULTY ONE", "SAMPLE FACULTY TWO"],
};

let db: DB;
let admin: string;
let pid: number;
let cs: number;
const prog = async (id = pid) => (await listPrograms(db)).find((p) => p.id === id)!;
beforeEach(async () => {
  db = await testDb();
  const a = await createUser(db, null, { email: "a@example.edu", name: "Admin", roles: ["admin"], password: "admin-pass-123" });
  if (!a.ok) throw new Error(a.error);
  admin = a.value.id;
  const mk = async (code: string) => {
    const r = await saveProgram(db, admin, null, { code, name: `${code} program name`, department: "Information Technology", active: true });
    if (!r.ok) throw new Error(r.error);
    return r.value.id;
  };
  pid = await mk("BSIT");
  cs = await mk("BSCS");
  await seedOutcomes(db, pid, OUTCOMES);
});

async function zipBytes(files: Record<string, string>) {
  const z = new JSZip();
  for (const [k, v] of Object.entries(files)) z.file(k, v);
  return new Uint8Array(await z.generateAsync({ type: "uint8array" }));
}

describe("DOCX upload checks", () => {
  const ok = { "[Content_Types].xml": "<Types/>", "word/document.xml": "<w:document/>" };
  it("accepts a plain docx", async () => expect((await openDocx(await zipBytes(ok))).ok).toBe(true));
  it("rejects files that are not ZIP/DOCX", async () => {
    expect((await openDocx(new TextEncoder().encode("hello"))).ok).toBe(false);
    expect((await openDocx(await zipBytes({ "a.txt": "x" }))).ok).toBe(false);
  });
  it("rejects macros", async () => {
    expect((await openDocx(await zipBytes({ ...ok, "word/vbaProject.bin": "x" }))).ok).toBe(false);
    expect((await openDocx(await zipBytes({ ...ok, "[Content_Types].xml": "<Types>application/vnd.ms-word.document.macroEnabled.main+xml</Types>" }))).ok).toBe(false);
  });
  it("rejects files over 10 MB", async () => {
    const big = new Uint8Array(10 * 1024 * 1024 + 1);
    big.set([0x50, 0x4b, 0x03, 0x04]);
    expect(await openDocx(big)).toMatchObject({ ok: false, error: expect.stringContaining("10 MB") });
  });
  it("rejects zip bombs", async () => {
    const z = new JSZip();
    z.file("[Content_Types].xml", "<Types/>");
    z.file("word/document.xml", "<w:document/>");
    z.file("word/bomb.xml", "0".repeat(101 * 1024 * 1024));
    const bytes = new Uint8Array(await z.generateAsync({ type: "uint8array", compression: "DEFLATE" }));
    expect(await openDocx(bytes)).toMatchObject({ ok: false, error: expect.stringContaining("100 MB") });
  });
});

describe("curriculum map", () => {
  it("imports, drops non-web links, and survives an export → import round trip", async () => {
    const r = await applyCurriculumImport(db, admin, pid, SAMPLE);
    expect(r).toMatchObject({ ok: true, value: { created: 3, updated: 0 } });
    const cur = await getCurriculum(db, pid);
    expect(cur.courses.map((c) => c.code)).toEqual(["CITE 001", "CITE 002", "CBS 404A"]);
    expect(cur.courses[1].syllabusUrl).toBeNull();
    expect(cur.courses[2].levels).toEqual({ 2: "D", 4: "D", 6: "D" });
    expect((await prog()).mapNames).toEqual(SAMPLE.names);

    await saveMapNames(db, admin, pid, SAMPLE.names, true);
    const bytes = await buildCurriculumMapDocx(await getSettings(db), await prog(), await getCurriculum(db, pid));
    const parsed = await parseCurriculumMapDocx(new Uint8Array(bytes));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.value.soNumbers).toEqual([1, 2, 3, 4, 5, 6]);
    expect(parsed.value.names).toEqual(SAMPLE.names);
    expect(parsed.value.warnings).toEqual([]);
    expect(parsed.value.courses).toEqual(
      cur.courses.map((c) => ({
        yearGroup: c.yearGroup, code: c.code, title: c.title, syllabusUrl: c.syllabusUrl, wlapUrl: c.wlapUrl, labManualUrl: c.labManualUrl,
        levels: Object.fromEntries(Object.entries(c.levels).map(([k, v]) => [String(k), v])),
      })),
    );
  });

  it("prints the names under the map only when switched on", async () => {
    await applyCurriculumImport(db, admin, pid, SAMPLE);
    const parse = async () => {
      const p = await parseCurriculumMapDocx(new Uint8Array(await buildCurriculumMapDocx(await getSettings(db), await prog(), await getCurriculum(db, pid))));
      if (!p.ok) throw new Error(p.error);
      return p.value.names;
    };
    expect(await parse()).toEqual([]);
    await saveMapNames(db, admin, pid, SAMPLE.names, true);
    expect(await parse()).toEqual(SAMPLE.names);
  });

  it("re-import updates by course code and reports courses not in the file", async () => {
    await applyCurriculumImport(db, admin, pid, SAMPLE);
    const r = await applyCurriculumImport(db, admin, pid, { courses: [{ ...SAMPLE.courses[0], title: "Intro to Computing", levels: { "1": "E" } }], names: [] });
    expect(r).toMatchObject({ ok: true, value: { created: 0, updated: 1, untouched: ["CITE 002", "CBS 404A"] } });
    const c = (await getCurriculum(db, pid)).courses.find((x) => x.code === "CITE 001")!;
    expect(c.title).toBe("Intro to Computing");
    expect(c.levels).toEqual({ 1: "E" });
  });

  it("creates SOs the program does not have yet, with a placeholder statement", async () => {
    const r = await applyCurriculumImport(db, admin, cs, { courses: [{ ...SAMPLE.courses[0], levels: { "1": "I", "7": "D" } }], names: [] });
    expect(r).toMatchObject({ ok: true, value: { created: 1, newSos: [1, 7] } });
    expect((await listOutcomes(db, cs)).map((s) => [s.number, s.statement])).toEqual([[1, SO_PLACEHOLDER], [7, SO_PLACEHOLDER]]);
    expect((await applyCurriculumImport(db, admin, cs, { courses: [{ ...SAMPLE.courses[0], levels: { "99": "D" } }], names: [] })).ok).toBe(false);
  });

  it("keeps each program's map apart", async () => {
    await applyCurriculumImport(db, admin, pid, SAMPLE);
    // The same course code may appear in two programs' maps.
    expect(await applyCurriculumImport(db, admin, cs, { courses: [SAMPLE.courses[0]], names: ["CS NAME"] })).toMatchObject({ ok: true, value: { created: 1, untouched: [] } });
    expect((await getCurriculum(db, pid)).courses).toHaveLength(3);
    expect((await getCurriculum(db, cs)).courses.map((c) => c.code)).toEqual(["CITE 001"]);
    expect((await prog()).mapNames).toEqual(SAMPLE.names);

    const it1 = await getCurriculum(db, pid);
    const csSo = (await getCurriculum(db, cs)).sos[0].id;
    // A BSIT course or SO cannot be changed through BSCS, even by an Admin.
    expect((await saveMapLevels(db, admin, cs, [{ courseId: it1.courses[0].id, soId: csSo, level: "D" }])).ok).toBe(false);
    expect((await saveMapLevels(db, admin, pid, [{ courseId: it1.courses[0].id, soId: csSo, level: "D" }])).ok).toBe(false);
    expect(await saveCourse(db, admin, cs, it1.courses[1].id, { ...SAMPLE.courses[1], syllabusUrl: null })).toEqual({ ok: false, error: "Course not found." });
  });

  it("saves grid edits and only audits real changes", async () => {
    await applyCurriculumImport(db, admin, pid, SAMPLE);
    const cur = await getCurriculum(db, pid);
    const so = (n: number) => cur.sos.find((s) => s.number === n)!.id;
    const id = cur.courses[0].id;
    expect(await saveMapLevels(db, admin, pid, [{ courseId: id, soId: so(1), level: "I" }])).toMatchObject({ ok: true, value: { changed: 0 } });
    expect(await saveMapLevels(db, admin, pid, [{ courseId: id, soId: so(1), level: "D" }, { courseId: id, soId: so(2), level: "" }, { courseId: id, soId: so(6), level: "E" }])).toMatchObject({ ok: true, value: { changed: 3 } });
    expect((await getCurriculum(db, pid)).courses[0].levels).toEqual({ 1: "D", 6: "E" });
    expect((await saveMapLevels(db, admin, pid, [{ courseId: id, soId: so(1), level: "X" }])).ok).toBe(false);
  });

  it("validates courses: code format, duplicates and web-only links", async () => {
    const base = { code: "cit 999", title: "Test Course", yearGroup: "4th Year, 1st Sem", syllabusUrl: "", wlapUrl: null, labManualUrl: null };
    const r = await saveCourse(db, admin, pid, null, base);
    expect(r.ok).toBe(true);
    expect((await getCurriculum(db, pid)).courses[0].code).toBe("CIT 999");
    expect((await saveCourse(db, admin, pid, null, base)).ok).toBe(false);
    expect((await saveCourse(db, admin, pid, null, { ...base, code: "Capstone" })).ok).toBe(false);
    expect((await saveCourse(db, admin, pid, null, { ...base, code: "CIT 998", syllabusUrl: "javascript:alert(1)" })).ok).toBe(false);
  });

  it("keeps a course added later with its year group", async () => {
    await applyCurriculumImport(db, admin, pid, SAMPLE);
    await saveCourse(db, admin, pid, null, { code: "CITE 099", title: "Added Later", yearGroup: SAMPLE.courses[0].yearGroup, syllabusUrl: null, wlapUrl: null, labManualUrl: null });
    const groups = (await getCurriculum(db, pid)).courses.map((c) => c.yearGroup);
    expect(groups.filter((g, i) => g !== groups[i - 1])).toEqual([...new Set(groups)]);
  });
});

// Runs only where the real reference file is present (it is never committed).
const REAL = "reference_forms/curriculum_map/BSIT SO Mapping and Syllabi.docx";
describe.skipIf(!existsSync(REAL))("the real BSIT curriculum map DOCX", () => {
  it("parses 49 courses with 6 SOs, and GEE 002B falls under 3rd Year, 1st Sem", async () => {
    const r = await parseCurriculumMapDocx(new Uint8Array(readFileSync(REAL)));
    if (!r.ok) throw new Error(r.error);
    expect(r.value.courses).toHaveLength(49);
    expect(r.value.soNumbers).toEqual([1, 2, 3, 4, 5, 6]);
    expect(r.value.warnings).toEqual([]);
    expect(r.value.courses.find((c) => c.code === "GEE 002B")?.yearGroup).toBe("3rd Year, 1st Sem");
    expect(r.value.courses.find((c) => c.code === "CBS 404A")?.levels).toEqual({ 2: "D", 4: "D", 6: "D" });
    expect(r.value.courses.find((c) => c.code === "CIT 402")?.levels).toEqual({ 1: "D", 3: "D", 4: "D", 6: "D" });
  });
});

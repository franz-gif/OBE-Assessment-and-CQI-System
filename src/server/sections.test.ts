import { beforeEach, describe, expect, it } from "vitest";
import { testDb } from "@/test/db";
import type { DB } from "@/db";
import { listAudit } from "./audit";
import { applyCurriculumImport, deleteCourse, getCurriculum } from "./curriculum";
import { saveProgram } from "./programs";
import { addStudent, applyRoster, deleteSection, getRoster, listSections, mySections, removeStudent, saveSection } from "./sections";
import { listTerms, pickTerm, saveTerm, termLabel } from "./terms";
import { createUser } from "./users";

let db: DB;
let admin: string;
let teacher: string;
let it1: number;
let cs: number;
let term: number;
let course: number;

const COURSE = { yearGroup: "4th Year, 1st Sem", code: "CIT 403", title: "Sample Course", levels: { "1": "D" }, syllabusUrl: null, wlapUrl: null, labManualUrl: null };

beforeEach(async () => {
  db = await testDb();
  const mk = async (email: string, roles: string[]) => {
    const r = await createUser(db, null, { email, name: email, roles, password: "long-enough-1" });
    if (!r.ok) throw new Error(r.error);
    return r.value.id;
  };
  admin = await mk("a@example.edu", ["admin"]);
  teacher = await mk("t@example.edu", ["faculty"]);
  const prog = async (code: string) => {
    const r = await saveProgram(db, admin, null, { code, name: `${code} program`, department: "", active: true });
    if (!r.ok) throw new Error(r.error);
    return r.value.id;
  };
  it1 = await prog("BSIT");
  cs = await prog("BSCS");
  await applyCurriculumImport(db, admin, it1, { courses: [COURSE], names: [] });
  course = (await getCurriculum(db, it1)).courses[0].id;
  const t = await saveTerm(db, admin, null, { semester: "2nd Semester", schoolYear: "2025-2026", isCurrent: true });
  if (!t.ok) throw new Error(t.error);
  term = t.value.id;
});

const section = async (name = "Section 1", facultyId = "") => {
  const r = await saveSection(db, admin, it1, null, { termId: term, courseId: course, name, facultyId });
  if (!r.ok) throw new Error(r.error);
  return r.value.id;
};

describe("terms", () => {
  it("validates school years, keeps one current term and labels terms like the reports", async () => {
    expect((await saveTerm(db, admin, null, { semester: "1st Semester", schoolYear: "2025-2027", isCurrent: false })).ok).toBe(false);
    expect((await saveTerm(db, admin, null, { semester: "2nd Semester", schoolYear: "2025-2026", isCurrent: false })).ok).toBe(false);
    const r = await saveTerm(db, admin, null, { semester: "1st Semester", schoolYear: "2026-2027", isCurrent: true });
    if (!r.ok) throw new Error(r.error);
    const all = await listTerms(db);
    expect(all.filter((t) => t.isCurrent).map((t) => t.id)).toEqual([r.value.id]);
    expect(all.map(termLabel)).toEqual(["1st Semester, SY 2026-2027", "2nd Semester, SY 2025-2026"]);
    expect((await pickTerm(db, String(term))).term?.id).toBe(term);
    expect((await pickTerm(db, undefined)).term?.id).toBe(r.value.id);
  });
});

describe("sections", () => {
  it("creates sections with a faculty, lists them per program, and refuses other programs' courses", async () => {
    const id = await section("Section 1", teacher);
    expect((await saveSection(db, admin, it1, null, { termId: term, courseId: course, name: "Section 1", facultyId: "" })).ok).toBe(false);
    expect((await saveSection(db, admin, cs, null, { termId: term, courseId: course, name: "Section 2", facultyId: "" })).ok).toBe(false);
    expect((await saveSection(db, admin, it1, null, { termId: term, courseId: course, name: "S2", facultyId: admin })).ok).toBe(false); // not Faculty
    expect(await listSections(db, it1, term)).toMatchObject([{ id, name: "Section 1", courseCode: "CIT 403", facultyName: "t@example.edu", size: 0 }]);
    expect(await listSections(db, cs, term)).toEqual([]);
    expect((await mySections(db, teacher, term)).map((s) => s.id)).toEqual([id]);
    expect((await saveSection(db, admin, cs, id, { termId: term, courseId: course, name: "Moved", facultyId: "" })).ok).toBe(false);
  });

  it("imports a roster, updates names by student number, removes missing students only when asked, and audits counts only", async () => {
    const id = await section();
    const rows = [{ studentNo: "1", name: "SAMPLE, ONE" }, { studentNo: "2", name: "SAMPLE, TWO" }];
    expect(await applyRoster(db, admin, id, rows, false)).toEqual({ ok: true, value: { added: 2, updated: 0, removed: 0, kept: 0 } });
    expect(await applyRoster(db, admin, id, [{ studentNo: "2", name: "SAMPLE, TWO B" }, { studentNo: "3", name: "SAMPLE, THREE" }], false)).toEqual({
      ok: true,
      value: { added: 1, updated: 1, removed: 0, kept: 1 },
    });
    expect((await getRoster(db, id)).map((r) => r.name)).toEqual(["SAMPLE, TWO B", "SAMPLE, THREE", "SAMPLE, ONE"]);
    expect(await applyRoster(db, admin, id, [{ studentNo: "3", name: "SAMPLE, THREE" }], true)).toMatchObject({ ok: true, value: { removed: 2 } });
    expect((await getRoster(db, id)).map((r) => r.studentNo)).toEqual(["3"]);
    expect((await applyRoster(db, admin, id, [{ studentNo: "9", name: "X" }, { studentNo: "9", name: "Y" }], false)).ok).toBe(false);
    expect(JSON.stringify(await listAudit(db))).not.toContain("SAMPLE");
  });

  it("adds and removes single students; only empty sections and courses without sections can be deleted", async () => {
    const id = await section();
    expect((await addStudent(db, admin, id, { studentNo: "7", name: "SAMPLE, SEVEN" })).ok).toBe(true);
    expect((await addStudent(db, admin, id, { studentNo: "7", name: "SAMPLE, SEVEN" })).ok).toBe(false);
    expect((await deleteSection(db, admin, it1, id)).ok).toBe(false);
    expect((await deleteCourse(db, admin, it1, course)).ok).toBe(false);
    const [s] = await getRoster(db, id);
    expect((await removeStudent(db, admin, id, s.id)).ok).toBe(true);
    expect((await deleteSection(db, admin, cs, id)).ok).toBe(false);
    expect((await deleteSection(db, admin, it1, id)).ok).toBe(true);
  });
});

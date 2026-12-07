import { beforeEach, describe, expect, it } from "vitest";
import { testDb } from "@/test/db";
import type { DB } from "@/db";
import { OUTCOMES } from "@/db/seed-data/outcomes";
import { listAudit } from "./audit";
import { applyCurriculumImport, getCurriculum } from "./curriculum";
import { seedOutcomes } from "./outcomes";
import { addSource, createPlan, getPlan, planOverview, saveSource } from "./plans";
import { saveProgram } from "./programs";
import { autoMap, buildRatingSheet, getRatings, saveRatings, sectionPis, setSubmitted, validateRatingRows } from "./ratings";
import { readTable, studentNoColumn } from "./roster-import";
import { applyRoster, getRoster, getSection, removeStudent, saveSection } from "./sections";
import { saveTerm } from "./terms";
import { createUser } from "./users";

let db: DB;
let admin: string;
let s1: number;
let s2: number;

const course = (code: string, levels: Record<string, string>) => ({ yearGroup: "4th Year", code, title: `${code} title`, levels, syllabusUrl: null, wlapUrl: null, labManualUrl: null });

beforeEach(async () => {
  db = await testDb();
  const a = await createUser(db, null, { email: "a@example.edu", name: "Admin", roles: ["admin"], password: "long-enough-1" });
  if (!a.ok) throw new Error(a.error);
  admin = a.value.id;
  const p = await saveProgram(db, admin, null, { code: "BSIT", name: "BSIT program", department: "", active: true });
  if (!p.ok) throw new Error(p.error);
  const pid = p.value.id;
  await seedOutcomes(db, pid, OUTCOMES);
  await applyCurriculumImport(db, admin, pid, { courses: [course("CIT 403", { "1": "D", "2": "D" })], names: [] });
  const cur = await getCurriculum(db, pid);
  const t = await saveTerm(db, admin, null, { semester: "2nd Semester", schoolYear: "2025-2026", isCurrent: true });
  if (!t.ok) throw new Error(t.error);
  const sec = async (name: string) => {
    const r = await saveSection(db, admin, pid, null, { termId: t.value.id, courseId: cur.courses[0].id, name, facultyId: "" });
    if (!r.ok) throw new Error(r.error);
    return r.value.id;
  };
  s1 = await sec("Section 1");
  s2 = await sec("Section 2");
  for (const id of [s1, s2])
    await applyRoster(db, admin, id, [{ studentNo: `${id}-1`, name: "SAMPLE, ONE" }, { studentNo: `${id}-2`, name: "SAMPLE, TWO" }], false);
  // SO 1 rates both sections on its 2 PIs; SO 2 rates only Section 1 on its 4 PIs.
  for (const n of [1, 2]) {
    const plan = await createPlan(db, admin, pid, t.value.id, cur.sos.find((s) => s.number === n)!.id);
    if (!plan.ok) throw new Error(plan.error);
    await addSource(db, admin, pid, plan.value.id, cur.courses[0].id);
    if (n === 2) {
      const src = (await getPlan(db, pid, plan.value.id))!.sources[0];
      await saveSource(db, admin, pid, src.id, {
        label: "",
        x: "1",
        sections: src.sections.map((s) => ({ sectionId: s.id, included: s.id === s1, excludedReason: "Sample reason" })),
        pis: src.pis.map((x) => ({ piId: x.piId, included: true, weight: String(x.weight) })),
      });
    }
  }
});

const ctx = async (id: number) => {
  const section = (await getSection(db, id))!;
  return { section, roster: await getRoster(db, id), pis: await sectionPis(db, section) };
};

describe("ratings", () => {
  it("rates a section on the PIs of every plan that includes it", async () => {
    expect((await ctx(s1)).pis.map((p) => p.label)).toEqual(["SO 1 · P1", "SO 1 · P2", "SO 2 · 2.1.a", "SO 2 · 2.1.b", "SO 2 · 2.2", "SO 2 · 2.3"]);
    expect((await ctx(s2)).pis.map((p) => p.label)).toEqual(["SO 1 · P1", "SO 1 · P2"]);
  });

  it("saves, changes and clears ratings; refuses bad values, other sections' PIs and submitted sections; audits counts only", async () => {
    const { section, roster, pis } = await ctx(s2);
    const [a, b] = roster.map((r) => r.id);
    const ids = [a, b];
    expect(await saveRatings(db, admin, section, ids, [{ studentId: a, piId: pis[0].id, raw: "4.5" }, { studentId: b, piId: pis[0].id, raw: "6" }])).toEqual({ ok: true, value: { changed: 2 } });
    expect(await saveRatings(db, admin, section, ids, [{ studentId: a, piId: pis[0].id, raw: "4.5" }, { studentId: b, piId: pis[0].id, raw: "" }])).toEqual({ ok: true, value: { changed: 1 } });
    expect(await getRatings(db, s2)).toEqual([{ studentId: a, piId: pis[0].id, value: 4.5 }]);

    expect((await saveRatings(db, admin, section, ids, [{ studentId: a, piId: pis[0].id, raw: "7" }])).ok).toBe(false);
    const so2Pi = (await ctx(s1)).pis[2].id;
    expect((await saveRatings(db, admin, section, ids, [{ studentId: a, piId: so2Pi, raw: "4" }])).ok).toBe(false);
    expect((await saveRatings(db, admin, section, ids, [{ studentId: 99999, piId: pis[0].id, raw: "4" }])).ok).toBe(false);

    await setSubmitted(db, admin, s2, true);
    expect((await saveRatings(db, admin, (await getSection(db, s2))!, ids, [{ studentId: a, piId: pis[0].id, raw: "5" }])).ok).toBe(false);
    await setSubmitted(db, admin, s2, false);
    expect((await saveRatings(db, admin, (await getSection(db, s2))!, ids, [{ studentId: a, piId: pis[0].id, raw: "5" }])).ok).toBe(true);

    const audit = JSON.stringify((await listAudit(db)).filter((x) => x.action.startsWith("ratings")));
    expect(audit).not.toMatch(/4\.5|"value"/);
  });

  it("counts submitted sections per SO plan (excluded sections do not count)", async () => {
    await setSubmitted(db, admin, s2, true);
    const section = (await getSection(db, s2))!;
    const o = await planOverview(db, section.programId, section.termId);
    expect(o.filter((x) => x.plan).map((x) => [x.so.number, x.sections, x.submitted])).toEqual([[1, 2, 1], [2, 1, 0]]);
  });

  it("removing a student from the section removes their ratings", async () => {
    const { section, roster, pis } = await ctx(s2);
    await saveRatings(db, admin, section, roster.map((r) => r.id), [{ studentId: roster[0].id, piId: pis[0].id, raw: "5" }]);
    await removeStudent(db, admin, s2, roster[0].id);
    expect(await getRatings(db, s2)).toEqual([]);
  });

  it("round-trips the offline sheet: download, fill, upload, map and validate", async () => {
    const { roster, pis } = await ctx(s1);
    const bytes = new Uint8Array(await buildRatingSheet("CIT 403 – Section 1", roster, pis, []));
    const t = await readTable(bytes, "sheet.xlsx");
    if (!t.ok) throw new Error(t.error);
    const h = t.value.findIndex((r) => studentNoColumn(r) >= 0);
    expect(h).toBe(3);
    const map = autoMap(t.value[h], pis);
    expect(Object.values(map)).toEqual([3, 4, 5, 6, 7, 8]);

    const noCol = studentNoColumn(t.value[h]);
    const rows = [
      ["1", roster[0].studentNo, "x", "4", "5.5", "", "3", "6", "1"],
      ["2", roster[1].studentNo, "x", "7", "4.255", "abc", "", "", ""],
      ["3", "UNKNOWN-9", "x", "4"],
      ["4", roster[0].studentNo, "x", "4"],
    ];
    const r = validateRatingRows(rows, noCol, map, roster, pis, h + 2);
    expect(r.cells).toHaveLength(5);
    expect(r.blanks).toBe(4);
    expect(r.errors).toEqual([
      "Row 6, SO 1 · P1: \"7\" is not a rating from 1 to 6 (at most 2 decimals).",
      "Row 6, SO 1 · P2: \"4.255\" is not a rating from 1 to 6 (at most 2 decimals).",
      "Row 6, SO 2 · 2.1.a: \"abc\" is not a rating from 1 to 6 (at most 2 decimals).",
      "Row 7: student number UNKNOWN-9 is not in this section's class list.",
      `Row 8: student number ${roster[0].studentNo} appears twice; the second row was skipped.`,
    ]);
    expect(r.notInFile).toBe(0);
  });

  it("maps a teacher's own sheet by PI code or statement", () => {
    const pis = [
      { id: 1, code: "2.1.a", statement: "First indicator", soNumber: 2, label: "SO 2 · 2.1.a" },
      { id: 2, code: null, statement: "Write clearly for an audience", soNumber: 3, label: "SO 3 · P1" },
      { id: 3, code: "2.3", statement: "Missing column", soNumber: 2, label: "SO 2 · 2.3" },
    ];
    expect(autoMap(["Student No", "Name", "2.1.a", "Write clearly for an audience (20%)"], pis)).toEqual({ 1: 2, 2: 3, 3: -1 });
  });
});

import { beforeEach, describe, expect, it } from "vitest";
import { testDb } from "@/test/db";
import type { DB } from "@/db";
import { OUTCOMES } from "@/db/seed-data/outcomes";
import { fmt2, pct } from "@/lib/attainment";
import { listAudit } from "./audit";
import { applyCurriculumImport, getCurriculum } from "./curriculum";
import { seedOutcomes } from "./outcomes";
import { addSource, createPlan, getPlan, saveSource } from "./plans";
import { saveProgram } from "./programs";
import { saveRatings, sectionPis } from "./ratings";
import { computeSo, getSnapshot, hashSoData, listSnapshots, loadSoData, saveSnapshot } from "./results";
import { applyRoster, getRoster, getSection, saveSection } from "./sections";
import { saveTerm } from "./terms";
import { createUser } from "./users";

let db: DB, admin: string, pid: number, planId: number, s1: number, s2: number;

beforeEach(async () => {
  db = await testDb();
  const a = await createUser(db, null, { email: "a@example.edu", name: "Admin", roles: ["admin"], password: "long-enough-1" });
  if (!a.ok) throw new Error(a.error);
  admin = a.value.id;
  const p = await saveProgram(db, admin, null, { code: "BSIT", name: "BSIT program", department: "", active: true });
  if (!p.ok) throw new Error(p.error);
  pid = p.value.id;
  await seedOutcomes(db, pid, OUTCOMES);
  await applyCurriculumImport(db, admin, pid, {
    courses: [{ yearGroup: "4th Year", code: "CIT 403", title: "System Integration", levels: { "1": "D" }, syllabusUrl: null, wlapUrl: null, labManualUrl: null }],
    names: [],
  });
  const cur = await getCurriculum(db, pid);
  const t = await saveTerm(db, admin, null, { semester: "2nd Semester", schoolYear: "2025-2026", isCurrent: true });
  if (!t.ok) throw new Error(t.error);
  const sec = async (name: string) => {
    const r = await saveSection(db, admin, pid, null, { termId: t.value.id, courseId: cur.courses[0].id, name, facultyId: "" });
    if (!r.ok) throw new Error(r.error);
    await applyRoster(db, admin, r.value.id, [{ studentNo: `${name}-1`, name: "SAMPLE, ONE" }, { studentNo: `${name}-2`, name: "SAMPLE, TWO" }], false);
    return r.value.id;
  };
  s1 = await sec("Section 1");
  s2 = await sec("Section 2");
  const plan = await createPlan(db, admin, pid, t.value.id, cur.sos.find((s) => s.number === 1)!.id);
  if (!plan.ok) throw new Error(plan.error);
  planId = plan.value.id;
  await addSource(db, admin, pid, planId, cur.courses[0].id);
  // Section 1: ONE 5/4, TWO 3/-. Section 2: ONE 6/6, TWO not rated at all.
  await rate(s1, [["5", "4"], ["3", ""]]);
  await rate(s2, [["6", "6"], ["", ""]]);
});

async function rate(sectionId: number, rows: string[][]) {
  const section = (await getSection(db, sectionId))!;
  const roster = await getRoster(db, sectionId);
  const pis = await sectionPis(db, section);
  const r = await saveRatings(db, admin, section, roster.map((x) => x.id), roster.flatMap((s, i) => pis.map((p, j) => ({ studentId: s.id, piId: p.id, raw: rows[i][j] }))));
  if (!r.ok) throw new Error(r.error);
}

describe("SO results", () => {
  it("pools the included sections of each source; unrated students are excluded from n", async () => {
    const d = (await loadSoData(db, pid, planId))!;
    expect(d.sources).toHaveLength(1);
    const s = d.sources[0];
    expect(s.label).toBe("System Integration (CIT 403)");
    expect(s.sections.map((x) => [x.name, x.size])).toEqual([["Section 1", 2], ["Section 2", 2]]);
    expect(s.students.map((x) => x.ratings)).toEqual([[5, 4], [3, null], [6, 6], [null, null]]);
    const r = computeSo(d);
    const src = r.sources[0];
    expect([src.N, src.n, src.notRated]).toEqual([4, 3, 1]);
    expect(src.pis.map((p) => [p.n, p.P])).toEqual([[3, 2], [2, 2]]);
    // X = 1, W = 0.5 each: [ 1{ 0.50(2) + 0.50(2) } ] / [ 1(3) ] x 100
    expect(r.solution.slice(1)).toEqual(["Degree of Attainment = [ 1{ 0.50(2) + 0.50(2) } ] ÷ [ 1(3) ] × 100", "= ( 2.00 ) ÷ 3.00 × 100", "= 2.00 ÷ 3.00 × 100 = 66.67%"]);
    expect(pct(r.doa)).toBe("66.67%");
    expect(r.attained).toBe(false);
    expect(fmt2(r.combinedMean)).toBe("4.83"); // W-weighted mean %: (77.78 + 83.33) / 2 = 80.56% of 6
  });

  it("an excluded section is left out", async () => {
    const src = (await getPlan(db, pid, planId))!.sources[0];
    await saveSource(db, admin, pid, src.id, {
      label: "",
      x: "1",
      sections: src.sections.map((s) => ({ sectionId: s.id, included: s.id === s1, excludedReason: "Used course-specific indicators" })),
      pis: src.pis.map((x) => ({ piId: x.piId, included: true, weight: String(x.weight) })),
    });
    const d = (await loadSoData(db, pid, planId))!;
    expect(d.sources[0].excluded).toEqual([{ name: "Section 2", reason: "Used course-specific indicators" }]);
    expect(d.sources[0].students).toHaveLength(2);
    expect(pct(computeSo(d).doa)).toBe("50.00%"); // [ 1{ 0.50(1) + 0.50(1) } ] / [ 1(2) ]
  });

  it("a snapshot keeps its data; changes to ratings make it out of date, resubmitting does not", async () => {
    const id = (await saveSnapshot(db, admin, pid, planId))!;
    const snap = (await getSnapshot(db, planId, id))!;
    expect(hashSoData((await loadSoData(db, pid, planId))!)).toBe(snap.hash);

    const { setSubmitted } = await import("./ratings");
    await setSubmitted(db, admin, s1, true);
    expect(hashSoData((await loadSoData(db, pid, planId))!)).toBe(snap.hash);
    await setSubmitted(db, admin, s1, false);

    await rate(s1, [["5", "4"], ["4", ""]]);
    const live = (await loadSoData(db, pid, planId))!;
    expect(hashSoData(live)).not.toBe(snap.hash);
    expect(pct(computeSo(live).doa)).toBe("83.33%");
    // The snapshot still gives the old result.
    const again = (await getSnapshot(db, planId, id))!;
    expect(pct(computeSo(again.data).doa)).toBe("66.67%");
    expect((await listSnapshots(db, planId)).map((s) => s.id)).toEqual([id]);

    const audit = (await listAudit(db)).find((e) => e.action === "results.snapshot")!;
    expect(JSON.stringify(audit.meta)).not.toMatch(/SAMPLE|"ratings"/);
  });
});

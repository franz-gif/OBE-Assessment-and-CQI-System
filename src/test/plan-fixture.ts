import { testDb } from "./db";
import { OUTCOMES } from "@/db/seed-data/outcomes";
import { applyCurriculumImport, getCurriculum } from "@/server/curriculum";
import { seedOutcomes } from "@/server/outcomes";
import { addSource, createPlan } from "@/server/plans";
import { saveProgram } from "@/server/programs";
import { saveRatings, sectionPis } from "@/server/ratings";
import { applyRoster, getRoster, getSection, saveSection } from "@/server/sections";
import { saveTerm } from "@/server/terms";
import { createUser } from "@/server/users";

/**
 * BSIT, 2nd Semester 2025-2026, an SO 1 plan with one source (CIT 403, Sections 1 and 2, two SAMPLE students each).
 * Ratings: Section 1: ONE 5/4, TWO 3/-. Section 2: ONE 6/6, TWO not rated at all.
 */
export async function planFixture() {
  const db = await testDb();
  const a = await createUser(db, null, { email: "a@example.edu", name: "Admin", roles: ["admin"], password: "long-enough-1" });
  if (!a.ok) throw new Error(a.error);
  const admin = a.value.id;
  const p = await saveProgram(db, admin, null, { code: "BSIT", name: "BSIT program", department: "", active: true });
  if (!p.ok) throw new Error(p.error);
  const pid = p.value.id;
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
  const s1 = await sec("Section 1");
  const s2 = await sec("Section 2");
  const plan = await createPlan(db, admin, pid, t.value.id, cur.sos.find((s) => s.number === 1)!.id);
  if (!plan.ok) throw new Error(plan.error);
  const planId = plan.value.id;
  await addSource(db, admin, pid, planId, cur.courses[0].id);

  async function rate(sectionId: number, rows: string[][]) {
    const section = (await getSection(db, sectionId))!;
    const roster = await getRoster(db, sectionId);
    const pis = await sectionPis(db, section);
    const r = await saveRatings(db, admin, section, roster.map((x) => x.id), roster.flatMap((s, i) => pis.map((p, j) => ({ studentId: s.id, piId: p.id, raw: rows[i][j] }))));
    if (!r.ok) throw new Error(r.error);
  }
  await rate(s1, [["5", "4"], ["3", ""]]);
  await rate(s2, [["6", "6"], ["", ""]]);

  const user = async (email: string, roles: string[], programIds: number[] = [pid]) => {
    const u = await createUser(db, admin, { email, name: `Sample ${email.split("@")[0]}`, roles, programIds, password: "long-enough-1" });
    if (!u.ok) throw new Error(u.error);
    return { id: u.value.id, roles: roles as never, programIds };
  };
  return { db, admin, pid, planId, s1, s2, rate, user, termId: t.value.id };
}

import { beforeEach, describe, expect, it } from "vitest";
import { testDb } from "@/test/db";
import type { DB } from "@/db";
import { OUTCOMES } from "@/db/seed-data/outcomes";
import { applyCurriculumImport, getCurriculum } from "./curriculum";
import { seedOutcomes } from "./outcomes";
import { addSource, createPlan, DEFAULT_SIGNATORIES, getPlan, planOverview, removeSource, savePlanSettings, saveSource } from "./plans";
import { saveProgram } from "./programs";
import { saveSection } from "./sections";
import { saveTerm } from "./terms";
import { createUser } from "./users";

let db: DB;
let admin: string;
let it1: number;
let cs: number;
let term: number;
let so2: number;
let courseIds: Record<string, number>;

const course = (code: string, levels: Record<string, string>) => ({ yearGroup: "4th Year", code, title: `${code} title`, levels, syllabusUrl: null, wlapUrl: null, labManualUrl: null });

beforeEach(async () => {
  db = await testDb();
  const a = await createUser(db, null, { email: "a@example.edu", name: "Admin", roles: ["admin"], password: "long-enough-1" });
  if (!a.ok) throw new Error(a.error);
  admin = a.value.id;
  const prog = async (code: string) => {
    const r = await saveProgram(db, admin, null, { code, name: `${code} program`, department: "", active: true });
    if (!r.ok) throw new Error(r.error);
    return r.value.id;
  };
  it1 = await prog("BSIT");
  cs = await prog("BSCS");
  await seedOutcomes(db, it1, OUTCOMES);
  await applyCurriculumImport(db, admin, it1, { courses: [course("CITE 006", { "2": "I" }), course("CBS 404A", { "2": "D" }), course("CIT 403", { "2": "E" })], names: [] });
  const cur = await getCurriculum(db, it1);
  courseIds = Object.fromEntries(cur.courses.map((c) => [c.code, c.id]));
  so2 = cur.sos.find((s) => s.number === 2)!.id;
  const t = await saveTerm(db, admin, null, { semester: "2nd Semester", schoolYear: "2025-2026", isCurrent: true });
  if (!t.ok) throw new Error(t.error);
  term = t.value.id;
  for (const name of ["Section 1", "Section 2"]) await saveSection(db, admin, it1, null, { termId: term, courseId: courseIds["CBS 404A"], name, facultyId: "" });
});

async function newPlan() {
  const r = await createPlan(db, admin, it1, term, so2);
  if (!r.ok) throw new Error(r.error);
  return r.value.id;
}

describe("SO assessment plan", () => {
  it("creates one plan per SO and term with default targets and signatories; other programs cannot", async () => {
    const id = await newPlan();
    expect((await createPlan(db, admin, it1, term, so2)).ok).toBe(false);
    expect((await createPlan(db, admin, cs, term, so2)).ok).toBe(false);
    const p = (await getPlan(db, it1, id))!;
    expect(p.plan).toMatchObject({ targetPct: 80, expectedMeanPct: 80, signatories: DEFAULT_SIGNATORIES });
    expect(await getPlan(db, cs, id)).toBeNull();
    expect((await planOverview(db, it1, term)).find((o) => o.so.id === so2)?.plan?.id).toBe(id);
  });

  it("copies targets and signatories from another plan of the same term", async () => {
    const id = await newPlan();
    const sig = [{ label: "Prepared by:", name: "Sample Chair", title: "SO Committee Chair" }, { label: "", name: "", title: "" }];
    expect((await savePlanSettings(db, admin, it1, id, { targetPct: "75", expectedMeanPct: 80, targetSource: "Sample Plan", signatories: sig })).ok).toBe(true);
    expect((await getPlan(db, it1, id))!.plan.signatories).toEqual([sig[0]]);
    expect((await savePlanSettings(db, admin, it1, id, { targetPct: 0, expectedMeanPct: 80, targetSource: "", signatories: [] })).ok).toBe(false);
    const so1 = (await getCurriculum(db, it1)).sos.find((s) => s.number === 1)!.id;
    const r = await createPlan(db, admin, it1, term, so1);
    if (!r.ok) throw new Error(r.error);
    expect((await getPlan(db, it1, r.value.id))!.plan).toMatchObject({ targetPct: 75, targetSource: "Sample Plan", signatories: [sig[0]] });
  });

  it("adds sources with all sections and equal weights, and re-splits X equally (0.5, then 1/3)", async () => {
    const id = await newPlan();
    await addSource(db, admin, it1, id, courseIds["CBS 404A"]);
    await addSource(db, admin, it1, id, courseIds["CITE 006"]);
    let p = (await getPlan(db, it1, id))!;
    expect(p.sources.map((s) => [s.course.code, s.x, s.level])).toEqual([["CBS 404A", 0.5, "D"], ["CITE 006", 0.5, "I"]]);
    expect(p.sources[0].pis.map((x) => x.weight)).toEqual([0.25, 0.25, 0.25, 0.25]);
    expect(p.sources[0].sections.map((s) => [s.name, s.included])).toEqual([["Section 1", true], ["Section 2", true]]);
    expect(p.candidates[0].code).toBe("CBS 404A"); // D first
    expect(p.warnings).toEqual(["CITE 006: no sections of this course in 2nd Semester, SY 2025-2026 yet."]);

    await addSource(db, admin, it1, id, courseIds["CIT 403"]);
    p = (await getPlan(db, it1, id))!;
    expect(p.sources.map((s) => s.x)).toEqual([1 / 3, 1 / 3, 1 / 3]);
    await removeSource(db, admin, it1, p.sources[2].id);
    expect((await getPlan(db, it1, id))!.sources.map((s) => s.x)).toEqual([0.5, 0.5]);
    expect((await addSource(db, admin, cs, id, courseIds["CIT 403"])).ok).toBe(false);
  });

  it("saves a source: exact fractions, excluded sections with reasons, its own PI set; validates", async () => {
    const id = await newPlan();
    await addSource(db, admin, it1, id, courseIds["CBS 404A"]);
    let p = (await getPlan(db, it1, id))!;
    const src = p.sources[0];
    const [s1, s2] = src.sections;
    const pis = p.pis.filter((x) => x.active);
    const input = {
      label: "",
      x: "1/2",
      sections: [
        { sectionId: s1.id, included: true, excludedReason: "" },
        { sectionId: s2.id, included: false, excludedReason: "" },
      ],
      pis: pis.map((x, i) => ({ piId: x.id, included: i < 3, weight: "1/3" })),
    };
    expect((await saveSource(db, admin, it1, src.id, input)).ok).toBe(true);
    p = (await getPlan(db, it1, id))!;
    expect(p.sources[0].pis.map((x) => x.weight)).toEqual([1 / 3, 1 / 3, 1 / 3]);
    expect(p.warnings).toEqual(["The levels of importance (X) do not add up to 1.", "CBS 404A: give the reason for each excluded section."]);

    input.sections[1].excludedReason = "Used course-specific indicators";
    input.x = "1";
    await saveSource(db, admin, it1, src.id, input);
    expect((await getPlan(db, it1, id))!.warnings).toEqual([]);

    expect((await saveSource(db, admin, it1, src.id, { ...input, x: "0.33.3" })).ok).toBe(false);
    expect((await saveSource(db, admin, it1, src.id, { ...input, pis: input.pis.map((x) => ({ ...x, included: false })) })).ok).toBe(false);
    expect((await saveSource(db, admin, it1, src.id, { ...input, pis: [{ piId: 99999, included: true, weight: "1" }] })).ok).toBe(false);
    expect((await saveSource(db, admin, cs, src.id, input)).ok).toBe(false);
  });
});

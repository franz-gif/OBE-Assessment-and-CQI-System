import { describe, expect, it } from "vitest";
import { soResult } from "./attainment";
import { cqiCandidates, cqiUnknownNumbers, demoCqiFields, loopProposal } from "./cqi";
import { so2Data } from "./__fixtures__/so-data";
import type { SoData } from "@/server/results";

const compute = (d: SoData) =>
  soResult(
    d.sources.map((s) => ({ label: s.label, X: s.x, weights: s.pis.map((p) => p.weight), classSize: s.students.length, ratings: s.students.map((x) => x.ratings) })),
    { targetPct: d.targetPct, expectedMeanPct: d.expectedMeanPct },
  );
const d = so2Data();
const r = compute(d);
const rules = { unsatisfactory: true, atThresholdPct: 40 };

describe("automatic CQI items from the 2nd Sem SO 2 results", () => {
  it("the course below the expected mean and its PIs with Unsatisfactory ratings or 40% at the threshold", () => {
    const c = cqiCandidates(7, d, r, rules);
    expect(c.map((x) => x.title)).toEqual([
      "CBS 404A (SO 2): mean rating 78.09%, below the 80% expected level",
      "CBS 404A PI 2.1.a (SO 2): 25 (40.32%) at the threshold",
      "CBS 404A PI 2.1.b (SO 2): 5 Unsatisfactory, 27 (43.55%) at the threshold",
      "CBS 404A PI 2.3 (SO 2): 4 Unsatisfactory",
    ]);
    // Stable keys: recomputing finds the same items.
    expect(cqiCandidates(7, d, r, rules).map((x) => x.ruleKey)).toEqual(c.map((x) => x.ruleKey));
    expect(new Set(c.map((x) => x.ruleKey)).size).toBe(c.length);
  });

  it("the rule is configurable", () => {
    expect(cqiCandidates(7, d, r, { unsatisfactory: false, atThresholdPct: 100 })).toHaveLength(1);
    expect(cqiCandidates(7, d, r, { unsatisfactory: false, atThresholdPct: 15 }).length).toBeGreaterThan(4);
  });

  it("an SO that is not attained gets its own item", () => {
    const c = cqiCandidates(7, d, compute({ ...d, targetPct: 99 }), rules);
    expect(c[0]).toMatchObject({ ruleKey: "plan:7:so", title: "SO 2 not attained: 98.01% against the 99% target" });
  });

  it("demo drafts fill every field and use only the baseline's numbers", () => {
    for (const c of cqiCandidates(7, d, r, rules)) {
      const f = demoCqiFields(c.baseline, "1st Semester, SY 2026-2027");
      expect(Object.values(f).every((v) => v.length > 0)).toBe(true);
      expect(cqiUnknownNumbers(f, c.baseline, "1st Semester, SY 2026-2027")).toEqual([]);
    }
    const pi = cqiCandidates(7, d, r, rules)[2];
    expect(demoCqiFields(pi.baseline, "").currentState).toBe(
      "In the 2nd Semester, SY 2025-2026, 57 of 62 students (91.94%) in CBS 404A obtained a satisfactory rating or higher in PI 2.1.b (design system models and its components), with a mean rating of 4.45 (74.19%). 5 students obtained an Unsatisfactory rating. 27 students were rated exactly at the Satisfactory threshold (43.55%).",
    );
    expect(cqiUnknownNumbers({ ...demoCqiFields(pi.baseline, ""), particulars: "Raise it to 4.9." }, pi.baseline, "")).toEqual(["4.9"]);
  });
});

describe("closing the loop", () => {
  const [course, , pi21b] = cqiCandidates(7, d, r, rules);
  // A later term in which every CBS 404A rating below 5 went up by one.
  const better: SoData = {
    ...d,
    term: "1st Semester, SY 2026-2027",
    sources: d.sources.map((s, i) => (i ? s : { ...s, students: s.students.map((x) => ({ ...x, ratings: x.ratings.map((v) => (v !== null && v < 5 ? v + 1 : v)) })) })),
  };

  it("proposes Effective when the same course and PI improved", () => {
    const later = compute(better);
    expect(loopProposal(pi21b.baseline, better.term, better, later)).toEqual({
      term: "1st Semester, SY 2026-2027",
      effective: true,
      text: "CBS 404A PI 2.1.b: satisfactory 91.94% → 100.00%, mean 4.45 → 4.97, Unsatisfactory 5 → 0, at the threshold 43.55% → 8.06%.",
    });
    expect(loopProposal(course.baseline, better.term, better, later)?.effective).toBe(true);
  });

  it("proposes Not effective when nothing changed, and null when the course was not assessed", () => {
    expect(loopProposal(pi21b.baseline, "later", d, r)?.effective).toBe(false);
    const without = { ...d, sources: d.sources.slice(1) };
    expect(loopProposal(pi21b.baseline, "later", without, compute(without))).toBeNull();
  });
});

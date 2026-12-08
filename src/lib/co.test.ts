import { describe, expect, it } from "vitest";
import { pct } from "./attainment";
import { coResult, coSummary } from "./co";

const base = {
  cos: [
    { id: 1, code: "CO1", statement: "Design a system" },
    { id: 2, code: "CO2", statement: "Test a system" },
  ],
  assessments: [
    { id: 10, coId: 1, name: "Quiz 1", maxPoints: 20 },
    { id: 11, coId: 1, name: "Project", maxPoints: 30 },
    { id: 12, coId: 2, name: "Lab 1", maxPoints: 10 },
  ],
  students: [
    { id: 1, name: "Student 001" },
    { id: 2, name: "Student 002" },
    { id: 3, name: "Student 003" },
  ],
  passing: 70,
  target: 70,
};

describe("CO attainment", () => {
  it("scores = earned / max over the scored assessments; met at >= passing; CO met at >= target", () => {
    const scores = new Map([
      ["1:10", 20], ["1:11", 15], // 35/50 = 70.00% -> meets (equal counts)
      ["2:10", 10], ["2:11", 24.5], // 34.5/50 = 69.00% -> does not
      ["3:10", 18], // blank project: 18/20 = 90.00%
      ["1:12", 7], ["2:12", 6.5],
    ]);
    const r = coResult({ ...base, scores });
    expect(r.students[0].scores.map(pct)).toEqual(["70.00%", "70.00%"]);
    expect(pct(r.students[1].scores[0])).toBe("69.00%");
    expect(pct(r.students[2].scores[0])).toBe("90.00%");
    expect(r.students[2].scores[1]).toBeNull(); // not scored on CO2
    const [co1, co2] = r.cos;
    expect(co1).toMatchObject({ n: 3, met: 2, verdict: "Not met", maxPoints: 50, assessments: ["Quiz 1", "Project"] });
    expect(pct(co1.metPct)).toBe("66.67%");
    expect(pct(co1.meanScorePct)).toBe("76.33%"); // (70 + 69 + 90) / 3
    expect(co2).toMatchObject({ n: 2, met: 1, verdict: "Not met" });
    expect(coSummary(r, 70, 70)[0]).toBe("CO1: 2 of 3 students (66.67%) scored 70% or higher (mean score 76.33%); the 70% target is not met.");
  });

  it("no scores", () => {
    const r = coResult({ ...base, scores: new Map() });
    expect(r.cos[0]).toMatchObject({ n: 0, verdict: "No scores", metPct: null });
    expect(coSummary(r, 70, 70)[0]).toBe("CO1: no scores yet.");
  });
});

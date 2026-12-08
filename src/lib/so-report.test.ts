import { describe, expect, it } from "vitest";
import { soResult } from "./attainment";
import { buildPrompt, demoProvider, draftNarratives, narrativeInput, unknownNumbers } from "./narratives";
import { buildReport } from "./so-report";
import type { SoData } from "@/server/results";
import { SO2_STATEMENT, so2Data } from "./__fixtures__/so-data";

const STATEMENT = SO2_STATEMENT;
const soData = so2Data;

const d = soData();
const r = soResult(
  d.sources.map((s) => ({ label: s.label, X: s.x, weights: s.pis.map((p) => p.weight), classSize: s.students.length, ratings: s.students.map((x) => x.ratings) })),
  { targetPct: 80, expectedMeanPct: 80 },
);
const rep = buildReport(d, r);

describe("SO report model against the 2nd Sem SO 2 reference", () => {
  it("course block lines, student table groups and summary rows", () => {
    const b = rep.blocks[0];
    expect(b.lines).toEqual([
      `Student Outcome (2): ${STATEMENT}`,
      "Program: Bachelor of Science in Information Technology",
      "Source of Assessment: CBS 404A – Cyber Threat Analysis and Modelling (Section 1, Section 2)",
      "Level of Contribution: Demonstrative (D)",
      "Time of Data Collection: 2nd Semester, SY 2025-2026",
    ]);
    expect(b.pis[0]).toBe("2.1.a Perform problem definition, data gathering, and systems analysis");
    expect(b.rows.filter((x) => "group" in x)).toEqual([{ group: "CBS 404A – Section 1 (24 students)" }, { group: "CBS 404A – Section 2 (38 students)" }]);
    expect(b.rows.filter((x) => "no" in x).map((x) => ("no" in x ? x.no : 0))).toEqual(Array.from({ length: 62 }, (_, i) => i + 1));
    expect(b.summary[3]).toEqual(["4.65", "4.45", "4.82", "4.82"]);
  });

  it("the Summary and Analysis text, word for word", () => {
    const p = rep.blocks[0].parts[0];
    expect(p.heading).toBe("Summary and Analysis:");
    expect(p.intro).toBe(
      "A total of 62 students enrolled in CBS 404A – Cyber Threat Analysis and Modelling (2 classes) for the 2nd Semester, SY 2025-2026 were assessed in SO (2): design, implement, and evaluate a computing-based solution to meet a given set of computing requirements in the context of the program’s discipline. All students were assessed using a six-point Likert scale (Very Poor-1, Poor-2, Unsatisfactory-3, Satisfactory-4, Good-5, Excellent-6). A rating of 4 (Satisfactory) or higher is considered satisfactory. Four performance indicators were used:",
    );
    expect(p.piList[1]).toBe("No. 2: Design system models and its components");
    expect(p.piParagraphs[0]).toBe(
      "In performance indicator No. 1, the evaluation result shows that 100.00% (62 out of 62) obtained a satisfactory rating or higher, with a mean rating of 4.65 (77.42% of the maximum score). 25 students (40.32%) were rated exactly at the Satisfactory (4) threshold.",
    );
    expect(p.piParagraphs[1]).toBe(
      "In performance indicator No. 2, the evaluation result shows that 91.94% (57 out of 62) obtained a satisfactory rating or higher, with a mean rating of 4.45 (74.19% of the maximum score). 5 students obtained an Unsatisfactory rating. 27 students (43.55%) were rated exactly at the Satisfactory (4) threshold.",
    );
    expect(rep.blocks[1].parts[0].piParagraphs[2]).toBe(
      "In performance indicator No. 3, the evaluation result shows that 100.00% (51 out of 51) obtained a satisfactory rating or higher, with a mean rating of 4.96 (82.68% of the maximum score). 10 students (19.61%) were rated exactly at the Satisfactory (4) threshold.",
    );
  });

  it("calculation section, supporting measure, comparison, target and conclusion", () => {
    expect(rep.table1).toEqual([
      ["Cyber Threat Analysis and Modelling (CBS 404A)", "62", "0.5", "62", "31.00"],
      ["Application Development and Emerging Technologies (CITE 006)", "51", "0.5", "51", "25.50"],
      ["Σ nᵢXᵢ", "56.50"],
    ]);
    expect(rep.piTables[0].rows[1]).toEqual(["2.1.b Design system models and its components", "P2", "0.25", "62", "57"]);
    expect(rep.solution.at(-1)).toBe("= 55.38 ÷ 56.50 × 100 = 98.01%");
    expect(rep.supportingMeasure).toBe(
      "Supporting measure – Mean Rating Attainment: Weighting each course by its virtual class size, the combined mean rating is 4.87 out of 6, or 81.23% of the maximum score. This is reported alongside the degree of attainment because the Assessment Plan sets the expected level of attainment as a mean rating, and because the percentage of satisfactory students alone cannot show how close the students are to the threshold.",
    );
    expect(rep.comparisonTitle).toBe("Comparison of the Two Assessed Sources");
    expect(rep.comparison[1]).toEqual(["PI 2", "91.94%", "4.45 (74.19%)", "100.00%", "5.12 (85.29%)"]);
    expect(rep.comparison.at(-1)).toEqual(["Course attainment", "96.37%", "78.09%", "100.00%", "85.05%"]);
    expect(rep.targetLine).toBe(
      "Target Level of Attainment for SO (2): 80% (IT Assessment Plan, expected level of attainment of SOs for SY 2023-2024 onward), with each student expected to obtain a rating of Satisfactory (4) or higher.",
    );
    expect(rep.conclusion).toBe(
      "The degree of attainment of 98.01% is higher than the 80% target level of attainment; therefore, SO 2 is ATTAINED. The supporting mean rating attainment is 81.23%. CBS 404A by itself has a mean rating of 78.09%, which is below the 80% expected level. This needs CQI action even though the outcome is attained overall.",
    );
    expect(rep.footer).toBe("SO 2 Assessment Report – 2nd Semester, SY 2025-2026");
    expect(rep.blocks[0].meanPct).toBe("78.09%");
  });
});

describe("narrative drafts", () => {
  const input = narrativeInput(d, r, rep);

  it("demo drafts use only computed numbers and pass the checks", async () => {
    const res = await draftNarratives(demoProvider, input);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(Object.keys(res.value.conclusions)).toEqual(["CBS 404A", "CITE 006"]);
    expect(res.value.conclusions["CITE 006"]).toContain("All students in CITE 006 obtained a satisfactory rating on all four indicators, and the course mean rating is 85.05%.");
    expect(res.value.conclusions["CITE 006"]).toContain("The relatively weakest indicator is PI 2.2 (develop and implement a computing-based solution), with a mean of 4.96 and 10 students at the threshold.");
    expect(res.value.conclusions["CBS 404A"]).toContain("This is below the 80% expected level.");
    expect(res.value.cqiActions.some((t) => t.includes("targeted remediation") && t.includes("CBS 404A"))).toBe(true);
    expect(unknownNumbers(res.value, input)).toEqual([]);
  });

  it("rejects a draft with a number that was not computed, or of the wrong form", async () => {
    const bad = await draftNarratives(async () => ({ conclusions: { "CBS 404A": "The mean is 4.51." }, analysis: [], cqiActions: [] }), input);
    expect(bad).toEqual({ ok: false, error: "The draft used numbers that were not computed (4.51); nothing was saved." });
    expect((await draftNarratives(async () => ({ analysis: "x" }), input)).ok).toBe(false);
  });

  it("the prompt holds aggregates only: no student names, numbers or individual ratings", () => {
    const named: SoData = {
      ...d,
      sources: d.sources.map((s) => ({ ...s, students: s.students.map((x, i) => ({ ...x, name: `DELACRUZ${i}, JUAN`, studentNo: `2099-1${String(i).padStart(4, "0")}` })) })),
    };
    const prompt = buildPrompt(narrativeInput(named, r, buildReport(named, r)));
    for (const s of named.sources.flatMap((x) => x.students)) {
      expect(prompt).not.toContain(s.name.split(",")[0]);
      expect(prompt).not.toContain(s.studentNo);
    }
    expect(prompt).not.toMatch(/"ratings"|"students"\s*:/);
    expect(prompt).not.toContain("Student 001");
  });
});

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fmt2, pct, piStats, Q, soResult, type PiStats, type SourceInput } from "./attainment";

// Fixtures: tools/step0/extract_so.py from the reference reports. Ratings as printed, students anonymized
// (Student 001...) and shuffled within their section; "reported" holds every number as the report prints it.
type Fixture = {
  term: string;
  so: number;
  courses: { pis: string[]; students: { id: string; group: string | null; ratings: string[] }[] }[];
  reported: {
    blocks: { summary: string[][]; paras: Record<string, { pct: string; P: number; n: number; mean: string; mean_pct: string; unsat: number; at4: number; at4_pct: string | null }> }[];
    table1: { label: string; N: number; X: string; n: number; nX: string; block: number; students: string[] }[];
    sum_nx: string;
    pi_tables: { W: string; n: number; P: number }[][];
    solution: string[];
    combined_mean: [string, string] | null;
    comparison: string[][];
    target: number;
    verdict: string;
  };
};
const DIR = join(__dirname, "__fixtures__", "so-reports");
const fixtures = readdirSync(DIR).map((f) => ({ file: f, fx: JSON.parse(readFileSync(join(DIR, f), "utf8")) as Fixture }));
const rating = (s: string) => (s.trim() === "" ? null : Number(s));

/** What the app stores: W as typed. The references print 0.33 for 1/3, and the plan page asks for "1/3". */
const weight = (all: string[], w: string) => (new Set(all).size === 1 ? 1 / all.length : Number(w));

function compute(fx: Fixture) {
  const inputs: SourceInput[] = fx.reported.table1.map((t, k) => {
    const ids = new Set(t.students);
    const W = fx.reported.pi_tables[k].map((r) => r.W);
    return {
      label: t.label,
      X: Number(t.X),
      weights: W.map((w) => weight(W, w)),
      classSize: t.N,
      ratings: fx.courses[t.block].students.filter((s) => ids.has(s.id)).map((s) => s.ratings.map(rating)),
    };
  });
  return soResult(inputs, { targetPct: fx.reported.target, expectedMeanPct: 80 });
}
const summaryRows = (s: PiStats) => [String(s.n), String(s.P), pct(s.pct), fmt2(s.mean), pct(s.meanPct)];

describe("Q (exact numbers)", () => {
  it("rounds half-up on the exact value, like the references", () => {
    expect(new Q(4925n, 1000n).fmt()).toBe("4.93");
    expect(Q.of(4.925).fmt()).toBe("4.93"); // 4.925 as a double is 4.92499...; read back as the exact 197/40
    expect(new Q(1n, 3n).fmt()).toBe("0.33");
    expect(new Q(2n, 3n).fmt()).toBe("0.67");
    expect(new Q(100n).fmt()).toBe("100.00");
    expect(new Q(-1n, 200n).fmt()).toBe("-0.01");
    expect(Q.of(1 / 3).mul(3).fmt()).toBe("1.00");
  });
});

describe("piStats", () => {
  it("excludes unrated students from n and counts the threshold band", () => {
    const s = piStats([4, 4.3, 4.5, 3.65, 6, null]);
    expect([s.n, s.P, s.unsat, s.atThreshold]).toEqual([5, 4, 1, 2]);
    expect(pct(s.pct)).toBe("80.00%");
    expect(fmt2(s.mean)).toBe("4.49");
  });
  it("gives no percentages when nobody was rated", () => {
    expect(piStats([null, null])).toMatchObject({ n: 0, pct: null, mean: null });
  });
});

describe("acceptance: the required reference reports", () => {
  it("SO 1, 1st Sem SY 2025-2026: 100.00%, combined mean 5.22 (86.99%)", () => {
    const r = compute(fixtures.find((f) => f.file === "1st_Sem_SY_2025-2026_SO1.json")!.fx);
    expect(r.sources.map((s) => s.n)).toEqual([80, 84]);
    expect(pct(r.doa)).toBe("100.00%");
    expect(fmt2(r.combinedMean)).toBe("5.22");
    expect(pct(r.combinedMeanPct)).toBe("86.99%");
    expect(r.attained).toBe(true);
  });
  it("SO 2, 2nd Sem SY 2025-2026: 98.01%, 4.87 (81.23%), CBS 404A 96.37% / 78.09%", () => {
    const r = compute(fixtures.find((f) => f.file === "2nd_Sem_SY_2025-2026_SO2.json")!.fx);
    expect(r.sources.map((s) => s.n)).toEqual([62, 51]);
    expect(r.sources[0].pis.map((p) => p.P)).toEqual([62, 57, 62, 58]);
    expect(pct(r.doa)).toBe("98.01%");
    expect(fmt2(r.combinedMean)).toBe("4.87");
    expect(pct(r.combinedMeanPct)).toBe("81.23%");
    expect(pct(r.sources[0].attainment)).toBe("96.37%");
    expect(pct(r.sources[0].meanPct)).toBe("78.09%");
    // Attained overall, but CBS 404A's mean rating is below the expected 80%: still needs CQI.
    expect(r.attained).toBe(true);
    expect(r.belowExpected).toEqual(["Cyber Threat Analysis and Modelling (CBS 404A)"]);
  });
});

describe.each(fixtures)("every number in $file", ({ fx }) => {
  const r = compute(fx);
  const rep = fx.reported;

  it("course blocks: the five summary rows and the per-PI paragraphs", () => {
    fx.courses.forEach((c, b) => {
      const stats = c.pis.map((_, j) => piStats(c.students.map((s) => rating(s.ratings[j]))));
      const rows = rep.blocks[b].summary;
      expect(stats.map(summaryRows)).toEqual(rows[0].map((_, j) => rows.map((row) => row[j])));
      for (const [j, p] of Object.entries(rep.blocks[b].paras)) {
        let s = stats[Number(j) - 1];
        // 2nd Sem SO 4 writes the paragraphs per section; the last section's paragraph is the one kept.
        if (p.n !== s.n) {
          const last = c.students.at(-1)!.group;
          s = piStats(c.students.filter((x) => x.group === last).map((x) => rating(x.ratings[Number(j) - 1])));
        }
        expect({ P: s.P, n: s.n, pct: pct(s.pct), mean: fmt2(s.mean), mean_pct: pct(s.meanPct), unsat: s.unsat, at4: s.atThreshold }).toEqual({
          P: p.P, n: p.n, pct: p.pct, mean: p.mean, mean_pct: p.mean_pct, unsat: p.unsat, at4: p.at4,
        });
        if (p.at4_pct) expect(pct(s.atThresholdPct)).toBe(p.at4_pct);
      }
    });
  });

  it("Table 1 and the weight tables", () => {
    expect(r.sources.map((s) => ({ N: s.N, n: s.n, nX: fmt2(s.nX) }))).toEqual(rep.table1.map((t) => ({ N: t.N, n: t.n, nX: t.nX })));
    expect(fmt2(r.denominator)).toBe(rep.sum_nx);
    expect(r.sources.map((s) => s.pis.map((p) => ({ n: p.n, P: p.P })))).toEqual(rep.pi_tables.map((t) => t.map((x) => ({ n: x.n, P: x.P }))));
    expect(r.sources.map((s) => s.W.map((w) => w.fmt(2)))).toEqual(rep.pi_tables.map((t) => t.map((x) => x.W)));
  });

  it("the worked Solution, line by line", () => {
    expect(r.solution).toEqual(rep.solution);
  });

  it("combined mean, comparison table and verdict", () => {
    if (rep.combined_mean) expect([fmt2(r.combinedMean), pct(r.combinedMeanPct)]).toEqual(rep.combined_mean);
    const piRows = rep.comparison.slice(2, -1);
    piRows.forEach((row, j) => {
      const cells = r.sources.flatMap((s) => (s.pis[j] ? [pct(s.pis[j].pct), `${fmt2(s.pis[j].mean)} (${pct(s.pis[j].meanPct)})`] : ["—", "—"]));
      expect([`PI ${j + 1}`, ...cells]).toEqual(row);
    });
    expect(["Course attainment", ...r.sources.flatMap((s) => [pct(s.attainment), pct(s.meanPct)])]).toEqual(rep.comparison.at(-1));
    expect(r.attained ? "ATTAINED" : "NOT ATTAINED").toBe(rep.verdict);
  });
});

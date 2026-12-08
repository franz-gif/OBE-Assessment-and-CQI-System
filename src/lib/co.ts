// CO attainment of one section (MASTER_PROMPT Section 7, "CO assessment"). Pure, exact arithmetic (Q).
// Student CO score = points earned / max points x 100 over the assessments tagged to the CO that the student
// was scored on (a blank cell leaves that assessment out for that student; enter 0 for work not submitted).
// A student meets the CO at >= passing %; the CO is met when >= target % of the students scored on it meet it.
import { pct, Q } from "./attainment";

export type CoInput = {
  cos: { id: number; code: string; statement: string }[];
  assessments: { id: number; coId: number; name: string; maxPoints: number }[];
  students: { id: number; name: string }[];
  scores: Map<string, number>; // `${studentId}:${assessmentId}` -> points
  passing: number;
  target: number;
};

export type CoRow = {
  id: number;
  code: string;
  statement: string;
  assessments: string[];
  maxPoints: number;
  n: number; // students scored on at least one of its assessments
  met: number;
  metPct: Q | null;
  meanScorePct: Q | null;
  verdict: "Met" | "Not met" | "No scores";
};

export function coResult(d: CoInput) {
  const scoreOf = (studentId: number, coId: number): Q | null => {
    let earned = new Q(0n);
    let max = new Q(0n);
    for (const a of d.assessments.filter((x) => x.coId === coId)) {
      const p = d.scores.get(`${studentId}:${a.id}`);
      if (p === undefined) continue;
      earned = earned.add(Q.of(p));
      max = max.add(Q.of(a.maxPoints));
    }
    return max.n === 0n ? null : earned.div(max).mul(100);
  };
  const perStudent = d.students.map((s) => ({ id: s.id, name: s.name, scores: d.cos.map((c) => scoreOf(s.id, c.id)) }));
  const passing = Q.of(d.passing);
  const target = Q.of(d.target);
  const cos: CoRow[] = d.cos.map((c, j) => {
    const list = perStudent.map((s) => s.scores[j]).filter((x): x is Q => x !== null);
    const met = list.filter((x) => x.cmp(passing) >= 0).length;
    const metPct = list.length ? new Q(BigInt(met) * 100n, BigInt(list.length)) : null;
    const own = d.assessments.filter((a) => a.coId === c.id);
    return {
      id: c.id,
      code: c.code,
      statement: c.statement,
      assessments: own.map((a) => a.name),
      maxPoints: own.reduce((t, a) => t + a.maxPoints, 0),
      n: list.length,
      met,
      metPct,
      meanScorePct: list.length ? list.reduce((a, b) => a.add(b), new Q(0n)).div(list.length) : null,
      verdict: !metPct ? "No scores" : metPct.cmp(target) >= 0 ? "Met" : "Not met",
    };
  });
  return { cos, students: perStudent };
}
export type CoResult = ReturnType<typeof coResult>;

/** One sentence per CO for the report's default Analysis. */
export function coSummary(r: CoResult, passing: number, target: number): string[] {
  return r.cos.map((c) =>
    c.metPct
      ? `${c.code}: ${c.met} of ${c.n} students (${pct(c.metPct)}) scored ${passing}% or higher (mean score ${pct(c.meanScorePct)}); the ${target}% target is ${c.verdict === "Met" ? "met" : "not met"}.`
      : `${c.code}: no scores yet.`,
  );
}

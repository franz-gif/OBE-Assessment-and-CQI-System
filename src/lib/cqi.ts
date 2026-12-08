// CQI rules (MASTER_PROMPT Step 7). Pure: which results create CQI items, demo drafts of the form fields, and the
// "closing the loop" proposal. Everything here works on aggregates (never names or individual ratings).
import { z } from "zod";
import { fmtX, pct, type SoResult } from "./attainment";
import { SATISFACTORY, SCALE_LABELS } from "./scale";
import type { CqiBaseline, CqiRules } from "@/db/schema";
import type { SoData } from "@/server/results";

export type CqiCandidate = { ruleKey: string; title: string; courseId: number | null; baseline: CqiBaseline };

const num = (q: { toNumber(): number } | null) => (q ? Math.round(q.toNumber() * 1e6) / 1e6 : 0);
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/**
 * One candidate per problem: the SO not attained; a source whose mean rating is below the expected level; a PI with
 * Unsatisfactory ratings or a large share at the threshold (rules). ruleKey makes recomputing idempotent.
 */
export function cqiCandidates(planId: number, d: SoData, r: SoResult, rules: CqiRules): CqiCandidate[] {
  const out: CqiCandidate[] = [];
  const so = d.so;
  if (r.attained === false)
    out.push({
      ruleKey: `plan:${planId}:so`,
      title: `SO ${so.number} not attained: ${pct(r.doa)} against the ${fmtX(r.target)}% target`,
      courseId: null,
      baseline: { kind: "so", term: d.term, so, shown: { doa: pct(r.doa), target: `${fmtX(r.target)}%` }, values: { doa: num(r.doa) } },
    });
  r.sources.forEach((s, i) => {
    const src = d.sources[i];
    const course = { id: src.courseId, code: src.courseCode, title: src.courseTitle, label: s.label };
    const key = `plan:${planId}:course:${src.courseId}:${s.label}`;
    if (s.meanPct && s.meanPct.cmp(r.expectedMean) < 0)
      out.push({
        ruleKey: key,
        title: `${src.courseCode} (SO ${so.number}): mean rating ${pct(s.meanPct)}, below the ${fmtX(r.expectedMean)}% expected level`,
        courseId: src.courseId,
        baseline: { kind: "course", term: d.term, so, course, shown: { meanPct: pct(s.meanPct), expected: `${fmtX(r.expectedMean)}%`, attainment: pct(s.attainment) }, values: { meanPct: num(s.meanPct) } },
      });
    s.pis.forEach((p, j) => {
      if (!p.n) return;
      const atPct = num(p.atThresholdPct);
      const hit = (rules.unsatisfactory && p.unsat > 0) || atPct >= rules.atThresholdPct;
      if (!hit) return;
      const pi = src.pis[j];
      const ref = pi.code ? `PI ${pi.code}` : `PI No. ${j + 1}`;
      const what = [p.unsat ? `${p.unsat} ${SCALE_LABELS[SATISFACTORY - 2]}` : "", atPct >= rules.atThresholdPct ? `${p.atThreshold} (${pct(p.atThresholdPct)}) at the threshold` : ""].filter(Boolean).join(", ");
      out.push({
        ruleKey: `${key}:pi:${pi.id}`,
        title: `${src.courseCode} ${ref} (SO ${so.number}): ${what}`,
        courseId: src.courseId,
        baseline: {
          kind: "pi",
          term: d.term,
          so,
          course,
          pi: { id: pi.id, ref, statement: pi.statement },
          shown: { n: String(p.n), P: String(p.P), pct: pct(p.pct), mean: p.mean!.fmt(2), meanPct: pct(p.meanPct), unsat: String(p.unsat), at: String(p.atThreshold), atPct: pct(p.atThresholdPct) },
          values: { pct: num(p.pct), meanPct: num(p.meanPct), unsat: p.unsat, atPct },
        },
      });
    });
  });
  return out;
}

export const cqiFieldsSchema = z.object({
  currentState: z.string().trim().max(4000),
  particulars: z.string().trim().max(4000),
  neededResources: z.string().trim().max(2000),
  targetDate: z.string().trim().max(200),
  responsible: z.string().trim().max(500),
  expectedOutcome: z.string().trim().max(2000),
});
export type CqiFields = z.infer<typeof cqiFieldsSchema>;

/** Numbers in the draft that are not in the baseline (or the term labels). [] = all match. */
export function cqiUnknownNumbers(f: CqiFields, b: CqiBaseline, nextTerm: string): string[] {
  const NUM = /\d+(?:\.\d+)*%?/g;
  const allowed = new Set([...(JSON.stringify(b).match(NUM) ?? []), ...(nextTerm.match(NUM) ?? [])]);
  const text = Object.values(f).join("\n");
  return [...new Set((text.match(NUM) ?? []).filter((t) => !allowed.has(t) && !allowed.has(t.replace(/%$/, ""))))];
}

/** Demo mode: rule-based text for every form field, from the baseline only. */
export function demoCqiFields(b: CqiBaseline, nextTerm: string): CqiFields {
  const c = b.course;
  const s = b.shown;
  const next = nextTerm || "the next term";
  if (b.kind === "so")
    return {
      currentState: `The SO ${b.so.number} assessment for the ${b.term} gave a degree of attainment of ${s.doa}, below the ${s.target} target level of attainment. SO ${b.so.number} is NOT ATTAINED.`,
      particulars: `Review the SO ${b.so.number} indicators, rubrics and learning activities in all source courses with the faculty concerned, and agree on course-level actions for the courses with the lowest results.`,
      neededResources: "SO Committee meeting time; course syllabi and rubrics.",
      targetDate: next,
      responsible: "SO Committee Chair; Program Chair; faculty of the source courses",
      expectedOutcome: `SO ${b.so.number} reaches at least the ${s.target} target level of attainment in ${next}.`,
    };
  if (b.kind === "course")
    return {
      currentState: `In the ${b.term}, ${c!.code} – ${c!.title} had a mean rating of ${s.meanPct} for SO ${b.so.number}, below the ${s.expected} expected level (course attainment ${s.attainment}).`,
      particulars: `In ${c!.code}, add guided exercises with formative feedback before the summative output on the SO ${b.so.number} indicators, and give students the rubric in advance.`,
      neededResources: "Exercise sets and a rubric checklist; faculty time for feedback.",
      targetDate: next,
      responsible: `Faculty of ${c!.code}; SO Committee Chair`,
      expectedOutcome: `The ${c!.code} mean rating for SO ${b.so.number} reaches at least the ${s.expected} expected level in ${next}.`,
    };
  const p = b.pi!;
  const unsat = Number(s.unsat) > 0;
  return {
    currentState:
      `In the ${b.term}, ${s.P} of ${s.n} students (${s.pct}) in ${c!.code} obtained a satisfactory rating or higher in ${p.ref} (${lower(p.statement)}), with a mean rating of ${s.mean} (${s.meanPct}).` +
      (unsat ? ` ${s.unsat} student${s.unsat === "1" ? "" : "s"} obtained an Unsatisfactory rating.` : "") +
      (s.at !== "0" ? ` ${s.at} student${s.at === "1" ? " was" : "s were"} rated exactly at the Satisfactory threshold (${s.atPct}).` : ""),
    particulars: unsat
      ? `Provide targeted remediation and mentoring for the students with Unsatisfactory ratings in ${p.ref}, and add a checklist for ${lower(p.statement)} with formative feedback before the summative output.`
      : `Introduce a checklist and worked examples for ${lower(p.statement)} in ${c!.code}, so that students at the Satisfactory threshold can reach Good; revise the rubric to separate Good from Excellent.`,
    neededResources: "Checklist and sample outputs; consultation hours.",
    targetDate: next,
    responsible: `Faculty of ${c!.code}`,
    expectedOutcome: unsat ? `No Unsatisfactory ratings in ${p.ref} in ${next}.` : `Fewer students rated exactly at the threshold in ${p.ref} in ${next}, and a higher mean rating.`,
  };
}

// ---- Closing the loop ----

export type LoopProposal = { term: string; effective: boolean; text: string };

/** Compares the item's baseline with the same SO (and course and PI) in a later term. null = not assessed there. */
export function loopProposal(b: CqiBaseline, laterTerm: string, d: SoData, r: SoResult): LoopProposal | null {
  if (b.kind === "so") {
    if (!r.doa) return null;
    const effective = r.attained === true;
    return { term: laterTerm, effective, text: `SO ${b.so.number}: degree of attainment ${b.shown.doa} → ${pct(r.doa)} (target ${fmtX(r.target)}%).` };
  }
  const i = d.sources.findIndex((s) => s.courseId === b.course!.id);
  if (i < 0) return null;
  const s = r.sources[i];
  if (b.kind === "course") {
    if (!s.meanPct) return null;
    const effective = s.meanPct.cmp(r.expectedMean) >= 0 && num(s.meanPct) > b.values.meanPct;
    return { term: laterTerm, effective, text: `${b.course!.code} mean rating ${b.shown.meanPct} → ${pct(s.meanPct)} (expected ${fmtX(r.expectedMean)}%).` };
  }
  const j = d.sources[i].pis.findIndex((p) => p.id === b.pi!.id);
  if (j < 0 || !s.pis[j].n) return null;
  const p = s.pis[j];
  const fewerUnsat = b.values.unsat > 0 ? p.unsat < b.values.unsat : true;
  const effective = fewerUnsat && num(p.meanPct) > b.values.meanPct && num(p.pct) >= b.values.pct;
  return {
    term: laterTerm,
    effective,
    text:
      `${b.course!.code} ${b.pi!.ref}: satisfactory ${b.shown.pct} → ${pct(p.pct)}, mean ${b.shown.mean} → ${p.mean!.fmt(2)}` +
      `, Unsatisfactory ${b.shown.unsat} → ${p.unsat}, at the threshold ${b.shown.atPct} → ${pct(p.atThresholdPct)}.`,
  };
}

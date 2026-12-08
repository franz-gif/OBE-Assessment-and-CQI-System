// Drafts of the report's text parts (MASTER_PROMPT Section 8): course conclusions, Analysis, CQI actions.
// Drafts see aggregates only (never names, student numbers or individual ratings), must match the schema, and
// may only use numbers that were computed. Without an AI provider the drafts are rule-based ("demo mode").
import { z } from "zod";
import { fmtX, pct, piStats, Q, type SoResult } from "./attainment";
import { SATISFACTORY } from "./scale";
import { word, type Narratives, type SoReport } from "./so-report";
import type { SoData } from "@/server/results";

export type NarrativeInput = {
  so: { number: number; statement: string };
  term: string;
  targetPct: string;
  expectedMeanPct: string;
  doa: string;
  verdict: string;
  combinedMeanPct: string;
  courses: {
    key: string;
    code: string;
    title: string;
    meanPct: string;
    studentsAssessed: number;
    studentsWithUnsatisfactory: number;
    sections: { name: string; n: number; meanPct: string }[];
    pis: { ref: string; statement: string; n: number; P: number; pct: string; mean: string; meanPct: string; unsatisfactory: number; atThreshold: number; atThresholdPct: string }[];
  }[];
  sources: { label: string; code: string; attainment: string; meanPct: string }[];
};

const weightedMean = (pis: { weight: number }[], ratings: (number | null)[][]) => {
  const st = pis.map((_, j) => piStats(ratings.map((r) => r[j])));
  return st.every((s) => s.meanPct) ? pct(pis.reduce((a, p, j) => a.add(Q.of(p.weight).mul(st[j].meanPct!)), new Q(0n))) : "—";
};

/** The only data a draft (or an AI prompt) is built from. */
export function narrativeInput(d: SoData, r: SoResult, rep: SoReport): NarrativeInput {
  let i = 0;
  return {
    so: d.so,
    term: d.term,
    targetPct: `${fmtX(r.target)}%`,
    expectedMeanPct: `${fmtX(r.expectedMean)}%`,
    doa: pct(r.doa),
    verdict: r.attained ? "ATTAINED" : "NOT ATTAINED",
    combinedMeanPct: pct(r.combinedMeanPct),
    courses: rep.blocks.map((b) => {
      // The sources in this block, in order (blocks group consecutive sources).
      const srcs = d.sources.slice(i, (i += b.parts.length));
      const first = srcs[0];
      const studs = srcs.flatMap((s) => s.students);
      return {
        key: b.key,
        code: b.courseCode,
        title: first.courseTitle,
        meanPct: b.meanPct,
        studentsAssessed: studs.filter((x) => x.ratings.some((v) => v !== null)).length,
        studentsWithUnsatisfactory: studs.filter((x) => x.ratings.some((v) => v !== null && v < SATISFACTORY)).length,
        sections: srcs.flatMap((s) =>
          s.sections.map((sec) => {
            const rows = s.students.filter((x) => x.section === sec.name).map((x) => x.ratings);
            return { name: sec.name, n: rows.filter((x) => x.some((v) => v !== null)).length, meanPct: weightedMean(first.pis, rows) };
          }),
        ),
        pis: b.stats.map((s, j) => ({
          ref: first.pis[j].code ? `PI ${first.pis[j].code}` : `PI No. ${j + 1}`,
          statement: first.pis[j].statement,
          n: s.n,
          P: s.P,
          pct: pct(s.pct),
          mean: s.mean ? s.mean.fmt(2) : "—",
          meanPct: pct(s.meanPct),
          unsatisfactory: s.unsat,
          atThreshold: s.atThreshold,
          atThresholdPct: pct(s.atThresholdPct),
        })),
      };
    }),
    sources: r.sources.map((s, k) => ({ label: s.label, code: d.sources[k].courseCode, attainment: pct(s.attainment), meanPct: pct(s.meanPct) })),
  };
}

const text = z.string().trim().min(1).max(2000);
export const narrativesSchema = z.object({
  conclusions: z.record(z.string(), text),
  analysis: z.array(text).max(12),
  cqiActions: z.array(text).max(15),
});

const NUM = /\d+(?:\.\d+)*%?/g;

/** Numbers in the text that are not in the input (computed values, PI codes, SO numbers). [] = all match. */
export function unknownNumbers(n: Narratives, input: NarrativeInput): string[] {
  const allowed = new Set(JSON.stringify(input).match(NUM) ?? []);
  const all = [...Object.values(n.conclusions), ...n.analysis, ...n.cqiActions].join("\n");
  return [...new Set((all.match(NUM) ?? []).filter((t) => !allowed.has(t) && !allowed.has(t.replace(/%$/, ""))))];
}

/** The prompt an AI provider would get: instructions and the aggregates as JSON. Nothing else. */
export function buildPrompt(input: NarrativeInput): string {
  return [
    "You write parts of an outcomes-based education SO Assessment Report for a Philippine college, in the formal, concise style of the examples.",
    "Write: (1) a short conclusion for each course (key = the course key), (2) Analysis paragraphs: strongest and weakest PIs, course comparison, groups of students who need intervention, (3) concrete CQI actions.",
    "Use only numbers that appear in the data, written exactly as given. Do not compute new numbers. Return JSON: {\"conclusions\": {key: text}, \"analysis\": [text], \"cqiActions\": [text]}.",
    "Example conclusion: \"All students in CITE 006 obtained a satisfactory rating on all four indicators, and the course mean rating is 85.05%. The relatively weakest indicator is PI 2.2 (develop and implement a computing-based solution), with a mean of 4.96 and 10 students at the threshold.\"",
    "Data:",
    JSON.stringify(input),
  ].join("\n");
}

export type DraftProvider = (prompt: string, input: NarrativeInput) => Promise<unknown>;

/** Runs a provider and accepts its draft only if it matches the schema and every number was computed. */
export async function draftNarratives(provider: DraftProvider, input: NarrativeInput): Promise<{ ok: true; value: Narratives } | { ok: false; error: string }> {
  const parsed = narrativesSchema.safeParse(await provider(buildPrompt(input), input));
  if (!parsed.success) return { ok: false, error: "The draft did not have the expected form; nothing was saved." };
  const keys = new Set(input.courses.map((c) => c.key));
  const value = { ...parsed.data, conclusions: Object.fromEntries(Object.entries(parsed.data.conclusions).filter(([k]) => keys.has(k))) };
  const bad = unknownNumbers(value, input);
  if (bad.length) return { ok: false, error: `The draft used numbers that were not computed (${bad.join(", ")}); nothing was saved.` };
  return { ok: true, value };
}

// ---- Demo mode: rule-based drafts from the computed aggregates ----

type Course = NarrativeInput["courses"][number];
type Pi = Course["pis"][number];
const num = (s: string) => Number(s.replace("%", "")) || 0;
const weakest = (c: Course) => [...c.pis].filter((p) => p.n).sort((a, b) => num(a.mean) - num(b.mean) || b.atThreshold - a.atThreshold)[0] as Pi | undefined;
const andList = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

export const demoProvider: DraftProvider = async (_prompt, inp) => {
  const exp = num(inp.expectedMeanPct);
  const conclusions: Record<string, string> = {};
  for (const c of inp.courses) {
    const w = weakest(c);
    if (!w) continue;
    const unsat = c.pis.reduce((a, p) => a + p.unsatisfactory, 0);
    const parts = [
      unsat === 0
        ? `All students in ${c.code} obtained a satisfactory rating on ${c.pis.length === 1 ? "the indicator" : `all ${word(c.pis.length)} indicators`}, and the course mean rating is ${c.meanPct}.`
        : `${c.code} has ${unsat} Unsatisfactory rating${unsat === 1 ? "" : "s"}, given to ${c.studentsWithUnsatisfactory} of the ${c.studentsAssessed} students assessed. The course mean rating is ${c.meanPct}.`,
      num(c.meanPct) < exp ? `This is below the ${inp.expectedMeanPct} expected level.` : "",
      `The relatively weakest indicator is ${w.ref} (${lower(w.statement)}), with a mean of ${w.mean}${w.atThreshold ? ` and ${w.atThreshold} student${w.atThreshold === 1 ? "" : "s"} at the threshold` : ""}.`,
    ];
    const secs = c.sections.filter((s) => s.n && s.meanPct !== "—");
    if (secs.length > 1) {
      const [hi, lo] = [...secs].sort((a, b) => num(b.meanPct) - num(a.meanPct)).filter((_, k, a) => k === 0 || k === a.length - 1);
      if (hi.meanPct !== lo.meanPct) parts.push(`${hi.name} performed better than ${lo.name} (${hi.meanPct} vs. ${lo.meanPct} mean rating).`);
    }
    conclusions[c.key] = parts.filter(Boolean).join(" ");
  }

  const analysis: string[] = [];
  const srcs = inp.sources.filter((s) => s.attainment !== "—");
  if (srcs.length > 1) {
    const sorted = [...srcs].sort((a, b) => num(b.attainment) - num(a.attainment));
    const [best, worst] = [sorted[0], sorted.at(-1)!];
    analysis.push(
      best.attainment === worst.attainment
        ? `The SO ${inp.so.number} degree of attainment is ${inp.doa}; all sources have a course attainment of ${best.attainment}.`
        : `The SO ${inp.so.number} degree of attainment is ${inp.doa}. ${worst.code} had the lower course attainment (${worst.attainment}) compared with ${best.attainment} for ${best.code}.`,
    );
  } else if (srcs.length) analysis.push(`The SO ${inp.so.number} degree of attainment is ${inp.doa}, from ${srcs[0].code} alone.`);
  const all = inp.courses.flatMap((c) => c.pis.filter((p) => p.n).map((p) => ({ c, p })));
  const low = [...all].sort((a, b) => num(a.p.mean) - num(b.p.mean))[0];
  const high = [...all].sort((a, b) => num(b.p.mean) - num(a.p.mean))[0];
  if (low && high && low !== high)
    analysis.push(
      `The strongest indicator is ${high.p.ref} in ${high.c.code} (mean ${high.p.mean}, ${high.p.meanPct}); the weakest is ${low.p.ref} in ${low.c.code} (mean ${low.p.mean}, ${low.p.meanPct}), where ${low.p.P} of ${low.p.n} students (${low.p.pct}) reached Satisfactory or higher.`,
    );
  for (const c of inp.courses)
    if (c.studentsWithUnsatisfactory)
      analysis.push(`${c.studentsWithUnsatisfactory} student${c.studentsWithUnsatisfactory === 1 ? "" : "s"} in ${c.code} had at least one Unsatisfactory rating. They are a specific group who need intervention, rather than a weakness of the whole class.`);

  const cqiActions: string[] = [];
  for (const c of inp.courses) {
    const w = weakest(c);
    if (!w) continue;
    if (num(c.meanPct) < exp || num(w.mean) < 4.5)
      cqiActions.push(`In ${c.code}, add guided exercises with formative feedback before the summative output, to raise ${w.ref} (${lower(w.statement)}).`);
    const crowded = c.pis.filter((p) => num(p.atThresholdPct) >= 30);
    if (crowded.length)
      cqiActions.push(`Introduce a checklist for ${andList(crowded.map((p) => p.ref))} in ${c.code}, so that students at the Satisfactory threshold can reach Good.`);
    if (c.studentsWithUnsatisfactory)
      cqiActions.push(`Provide targeted remediation and mentoring for the ${c.studentsWithUnsatisfactory} ${c.code} student${c.studentsWithUnsatisfactory === 1 ? "" : "s"} with Unsatisfactory ratings, and track them in the succeeding courses.`);
    if (c.pis.every((p) => p.pct === "100.00%" && num(p.mean) >= 5))
      cqiActions.push(`Revise the ${c.code} rubric so that it separates Good from Excellent, since all students already meet the threshold.`);
  }
  if (!cqiActions.length) cqiActions.push(`Continue the current learning activities and monitor the SO ${inp.so.number} results next term.`);
  return { conclusions, analysis, cqiActions };
};

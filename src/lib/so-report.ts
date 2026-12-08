// The SO Assessment Report as data (MASTER_PROMPT 3.1, layout and wording checked against the references in
// Step 0). Numbers and the per-PI paragraphs come from code; course conclusions, Analysis and CQI actions are
// narratives (drafted, then edited by people). Pure: the DOCX, the print view and the tests all read this model.
import { fmt2, fmtX, pct, piStats, Q, type PiStats, type SoResult } from "./attainment";
import { SATISFACTORY, SCALE_LABELS, SCALE_MAX } from "./scale";
import type { SoData } from "@/server/results";

const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
export const word = (n: number) => WORDS[n] ?? String(n);
export const Word = (n: number) => word(n).charAt(0).toUpperCase() + word(n).slice(1);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const sentence = (s: string) => (/[.!?]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);
export const LEVEL_TEXT = { I: "Introductory (I)", E: "Enabling (E)", D: "Demonstrative (D)" } as const;

export const SUMMARY_LABELS = [
  "Actual no. of students who were assessed for a given PI (n)",
  "Actual no. of students who got a satisfactory rating and higher (P)",
  "Percentage of students who got a satisfactory rating and higher (P/n)",
  `Mean rating (${SCALE_MAX}-point scale)`,
  "Mean rating (% of maximum score)",
];

export type Narratives = {
  conclusions: Record<string, string>; // per course block, keyed by ReportBlock.key
  analysis: string[];
  cqiActions: string[];
};
export const EMPTY_NARRATIVES: Narratives = { conclusions: {}, analysis: [], cqiActions: [] };

export type StudentRow = { no: number; name: string; ratings: string[]; unsat: boolean[] };
export type ReportPart = { heading: string; intro: string; piList: string[]; piParagraphs: string[] };
export type ReportBlock = {
  key: string; // course code (+ index when one course appears in two blocks)
  courseCode: string;
  lines: string[]; // Student Outcome, Program, Source, Level, Time
  pis: string[]; // column headers: "2.1.a Perform problem..." or the statement
  rows: ({ group: string } | StudentRow)[];
  summary: string[][]; // 5 rows x PIs
  stats: PiStats[];
  meanPct: string; // W-weighted, for the narratives
  parts: ReportPart[];
};

export type SoReport = {
  so: { number: number; statement: string };
  term: string;
  programName: string;
  department: string;
  blocks: ReportBlock[];
  table1: string[][]; // Source, N, X, n, nX; last row Σ
  piTables: { label: string; rows: string[][] }[]; // PI, P1, W, n, P
  formula: string;
  solution: string[];
  supportingMeasure: string;
  comparisonTitle: string;
  comparisonHead: string[];
  comparison: string[][];
  targetLine: string;
  conclusion: string;
  exclusions: string[]; // printed as the last CQI actions
  signatories: { label: string; name: string; title: string }[];
  footer: string;
};

const piHeader = (p: { code: string | null; statement: string }) => (p.code ? `${p.code} ${p.statement}` : p.statement);

/** Per-PI paragraph, exactly as the references word it (singular forms corrected). */
export function piParagraph(j: number, s: PiStats): string {
  let t = `In performance indicator No. ${j}, the evaluation result shows that ${pct(s.pct)} (${s.P} out of ${s.n}) obtained a satisfactory rating or higher, with a mean rating of ${fmt2(s.mean)} (${pct(s.meanPct)} of the maximum score).`;
  if (s.unsat) t += ` ${plural(s.unsat, "student", "students")} obtained an ${SCALE_LABELS[SATISFACTORY - 2]} rating.`;
  if (s.atThreshold)
    t += ` ${plural(s.atThreshold, "student", "students")} (${pct(s.atThresholdPct)}) ${s.atThreshold === 1 ? "was" : "were"} rated exactly at the ${SCALE_LABELS[SATISFACTORY - 1]} (${SATISFACTORY}) threshold.`;
  return t;
}

export function buildReport(d: SoData, r: SoResult): SoReport {
  const soLine = `Student Outcome (${d.so.number}): ${d.so.statement}`;
  const scale = `All students were assessed using a ${word(SCALE_MAX)}-point Likert scale (${SCALE_LABELS.map((l, i) => `${l}-${i + 1}`).join(", ")}). A rating of ${SATISFACTORY} (${SCALE_LABELS[SATISFACTORY - 1]}) or higher is considered satisfactory.`;

  // Course blocks: consecutive sources of the same course with the same PIs share one block (2nd Sem SO 4:
  // two one-section sources of CBS 404A, one student table, a "Summary and Analysis" per section).
  const groups: number[][] = [];
  d.sources.forEach((s, i) => {
    const last = groups.at(-1);
    const prev = last ? d.sources[last[0]] : null;
    if (prev && prev.courseCode === s.courseCode && JSON.stringify(prev.pis.map((p) => p.statement)) === JSON.stringify(s.pis.map((p) => p.statement))) last!.push(i);
    else groups.push([i]);
  });
  const keys = new Map<string, number>();
  const blocks: ReportBlock[] = groups.map((idx) => {
    const first = d.sources[idx[0]];
    const studs = idx.flatMap((i) => d.sources[i].students);
    const sectionNames = idx.flatMap((i) => d.sources[i].sections.map((x) => x.name));
    const k = (keys.get(first.courseCode) ?? 0) + 1;
    keys.set(first.courseCode, k);
    const stats = first.pis.map((_, j) => piStats(studs.map((x) => x.ratings[j])));
    const rows: ReportBlock["rows"] = [];
    let no = 0;
    for (const name of sectionNames) {
      const inSec = studs.filter((x) => x.section === name);
      if (sectionNames.length > 1) rows.push({ group: `${first.courseCode} – ${name} (${plural(inSec.length, "student", "students")})` });
      for (const x of inSec)
        rows.push({ no: ++no, name: x.name, ratings: x.ratings.map((v) => (v === null ? "" : String(v))), unsat: x.ratings.map((v) => v !== null && v < SATISFACTORY) });
    }
    const part = (heading: string, list: typeof studs, classes: number): ReportPart => {
      const st = first.pis.map((_, j) => piStats(list.map((x) => x.ratings[j])));
      const n = list.filter((x) => x.ratings.some((v) => v !== null)).length;
      return {
        heading,
        intro:
          `A total of ${plural(n, "student", "students")} enrolled in ${first.courseCode} – ${first.courseTitle} (${plural(classes, "class", "classes")}) for the ${d.term} ` +
          `${n === 1 ? "was" : "were"} assessed in SO (${d.so.number}): ${sentence(lowerFirst(d.so.statement))} ${scale} ` +
          `${Word(first.pis.length)} performance ${first.pis.length === 1 ? "indicator was" : "indicators were"} used:`,
        piList: first.pis.map((p, j) => `No. ${j + 1}: ${p.statement}`),
        piParagraphs: st.map((s, j) => piParagraph(j + 1, s)),
      };
    };
    const parts =
      idx.length === 1
        ? [part("Summary and Analysis:", studs, first.sections.length)]
        : idx.map((i) => {
            const s = d.sources[i];
            return part(`Summary and Analysis – ${s.courseCode} ${s.sections.map((x) => x.name).join(", ")}:`, s.students, s.sections.length);
          });
    const weighted = stats.every((s) => s.meanPct) ? first.pis.reduce((a, p, j) => a.add(Q.of(p.weight).mul(stats[j].meanPct!)), new Q(0n)) : null;
    return {
      key: k === 1 ? first.courseCode : `${first.courseCode} (${k})`,
      courseCode: first.courseCode,
      lines: [
        soLine,
        `Program: ${d.program.name}`,
        `Source of Assessment: ${first.courseCode} – ${first.courseTitle}${sectionNames.length ? ` (${sectionNames.join(", ")})` : ""}`,
        ...(first.level ? [`Level of Contribution: ${LEVEL_TEXT[first.level]}`] : []),
        `Time of Data Collection: ${d.term}`,
      ],
      pis: first.pis.map(piHeader),
      rows,
      summary: [
        stats.map((s) => String(s.n)),
        stats.map((s) => String(s.P)),
        stats.map((s) => pct(s.pct)),
        stats.map((s) => fmt2(s.mean)),
        stats.map((s) => pct(s.meanPct)),
      ],
      stats,
      meanPct: pct(weighted),
      parts,
    };
  });

  const maxPis = Math.max(0, ...r.sources.map((s) => s.pis.length));
  const t = fmtX(r.target);
  const verdict = r.attained ? "ATTAINED" : "NOT ATTAINED";
  const below = r.sources.filter((s) => s.meanPct && s.meanPct.cmp(r.expectedMean) < 0);
  const conclusion = r.doa
    ? [
        `The degree of attainment of ${pct(r.doa)} is ${["lower than", "equal to", "higher than"][r.doa.cmp(r.target) + 1]} the ${t}% target level of attainment; therefore, SO ${d.so.number} is ${verdict}.`,
        `The supporting mean rating attainment is ${pct(r.combinedMeanPct)}.`,
        ...below.map(
          (s) =>
            `${d.sources[r.sources.indexOf(s)].courseCode} by itself has a mean rating of ${pct(s.meanPct)}, which is below the ${fmtX(r.expectedMean)}% expected level. This needs CQI action${r.attained ? " even though the outcome is attained overall" : ""}.`,
        ),
      ].join(" ")
    : "No ratings have been entered yet.";

  return {
    so: d.so,
    term: d.term,
    programName: d.program.name,
    department: d.program.department,
    blocks,
    table1: [
      ...r.sources.map((s) => [s.label, String(s.N), fmtX(s.X), String(s.n), fmt2(s.nX)]),
      ["Σ nᵢXᵢ", fmt2(r.denominator)],
    ],
    piTables: r.sources.map((s, i) => ({
      label: s.label,
      rows: d.sources[i].pis.map((p, j) => [piHeader(p), `P${j + 1}`, s.W[j].fmt(2), String(s.pis[j].n), String(s.pis[j].P)]),
    })),
    formula: r.solution[0] ?? "Degree of Attainment = [ Σ Xᵢ ( Σ Wᵢⱼ · Pᵢⱼ ) ] ÷ [ Σ Xᵢ · nᵢ ] × 100",
    solution: r.solution.slice(1),
    supportingMeasure:
      `Supporting measure – Mean Rating Attainment: Weighting each course by its virtual class size, the combined mean rating is ${fmt2(r.combinedMean)} out of ${SCALE_MAX}, or ${pct(r.combinedMeanPct)} of the maximum score. ` +
      "This is reported alongside the degree of attainment because the Assessment Plan sets the expected level of attainment as a mean rating, and because the percentage of satisfactory students alone cannot show how close the students are to the threshold.",
    comparisonTitle: `Comparison of the ${r.sources.length === 1 ? "Assessed Source" : `${Word(r.sources.length)} Assessed Sources`}`,
    comparisonHead: ["Comparison Item", ...r.sources.map((s) => s.label)],
    comparison: [
      ...Array.from({ length: maxPis }, (_, j) => [
        `PI ${j + 1}`,
        ...r.sources.flatMap((s) => (s.pis[j] ? [pct(s.pis[j].pct), `${fmt2(s.pis[j].mean)} (${pct(s.pis[j].meanPct)})`] : ["—", "—"])),
      ]),
      ["Course attainment", ...r.sources.flatMap((s) => [pct(s.attainment), pct(s.meanPct)])],
    ],
    targetLine: `Target Level of Attainment for SO (${d.so.number}): ${t}%${d.targetSource ? ` (${d.targetSource})` : ""}, with each student expected to obtain a rating of ${SCALE_LABELS[SATISFACTORY - 1]} (${SATISFACTORY}) or higher.`,
    conclusion,
    exclusions: d.sources.flatMap((s) => s.excluded.map((x) => `${s.courseCode} ${x.name} was not included in this computation${x.reason ? `: ${lowerFirst(sentence(x.reason))}` : "."}`)),
    signatories: d.signatories.filter((s) => s.label || s.name || s.title),
    footer: `SO ${d.so.number} Assessment Report – ${d.term}`,
  };
}

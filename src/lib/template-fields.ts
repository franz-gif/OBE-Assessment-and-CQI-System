// Placeholders of uploaded DOCX templates (MASTER_PROMPT Section 4; names from the Step 0 plan, 5.3).
// FIELDS is the reference shown to users and the source of the sample templates; the builders turn the same
// models the built-in layouts use into the data a template is filled with. Pure: no I/O.
import type { TemplateType } from "@/db/schema";
import type { CoResult } from "./co";
import { pct } from "./attainment";
import type { Narratives, SoReport } from "./so-report";

export type Field = { tag: string; desc: string; required?: boolean; loop?: Field[]; table?: boolean };

const COMMON: Field[] = [
  { tag: "institution.name", desc: "Institution name" },
  { tag: "institution.campus", desc: "Campus" },
  { tag: "institution.college", desc: "College" },
  { tag: "institution.department", desc: "Department of the program" },
  { tag: "program.code", desc: "Program code, e.g. BSIT" },
  { tag: "program.name", desc: "Program name" },
  { tag: "term.label", desc: "Term, e.g. 2nd Semester, SY 2025-2026" },
  { tag: "generated_at", desc: "Date the file was generated" },
  { tag: "doc.code", desc: "Document code (Settings)" },
];

export const TEMPLATE_LABELS: Record<TemplateType, string> = {
  so_report: "SO Assessment Report",
  cqi_form: "CQI Form",
  curriculum_map: "Curriculum Map",
  co_report: "CO Assessment Report",
};

export const FIELDS: Record<TemplateType, Field[]> = {
  so_report: [
    ...COMMON,
    { tag: "draft", desc: '"DRAFT – not yet approved" until the report is approved, else empty' },
    { tag: "so.number", desc: "SO number", required: true },
    { tag: "so.statement", desc: "SO statement", required: true },
    { tag: "so.statement_lower", desc: "SO statement starting in lower case" },
    {
      tag: "courses",
      desc: "One block per source course",
      required: true,
      loop: [
        { tag: "code", desc: "Course code" },
        { tag: "lines", desc: "Header lines (Student Outcome, Program, Source, Level, Time)", loop: [{ tag: "text", desc: "Line" }] },
        { tag: "pi_headers", desc: "PI column headers (joined with | )" },
        { tag: "students", desc: "Student rows (put the loop tags in one table row)", table: true, loop: [
          { tag: "no", desc: "No." },
          { tag: "display_name", desc: "Name (or Student 001 if Settings say so)" },
          { tag: "section", desc: "Section" },
          { tag: "ratings", desc: "Ratings", loop: [{ tag: "value", desc: "Rating" }] },
        ] },
        { tag: "pis", desc: "One per PI", loop: [
          { tag: "no", desc: "PI number" },
          { tag: "header", desc: "PI code and statement" },
          { tag: "n", desc: "n" },
          { tag: "P", desc: "P" },
          { tag: "pct", desc: "% satisfactory" },
          { tag: "mean", desc: "Mean rating" },
          { tag: "mean_pct", desc: "Mean (% of maximum)" },
          { tag: "unsat", desc: "No. below Satisfactory" },
          { tag: "at_threshold", desc: "No. at the threshold" },
          { tag: "at_threshold_pct", desc: "% at the threshold" },
        ] },
        { tag: "analyses", desc: '"Summary and Analysis" parts', loop: [
          { tag: "heading", desc: "Heading" },
          { tag: "intro", desc: "Intro paragraph" },
          { tag: "pi_list", desc: "PI list", loop: [{ tag: "text", desc: "No. k: statement" }] },
          { tag: "paragraphs", desc: "Per-PI paragraphs", loop: [{ tag: "text", desc: "Paragraph" }] },
        ] },
        { tag: "conclusion", desc: "Course conclusion (written text)" },
      ],
    },
    { tag: "sources", desc: "Table 1 rows", table: true, loop: [
      { tag: "label", desc: "Source" },
      { tag: "N", desc: "Class size N" },
      { tag: "X", desc: "Level of importance X" },
      { tag: "n", desc: "Assessed n" },
      { tag: "nX", desc: "Virtual class size nX" },
    ] },
    { tag: "sum_nX", desc: "Σ nX" },
    { tag: "formula", desc: "Degree of Attainment formula" },
    { tag: "solution", desc: "Worked solution lines", loop: [{ tag: "text", desc: "Line" }] },
    { tag: "degree_of_attainment", desc: "Degree of attainment, e.g. 98.01%", required: true },
    { tag: "verdict", desc: "ATTAINED or NOT ATTAINED", required: true },
    { tag: "target_pct", desc: "Target, e.g. 80" },
    { tag: "combined_mean", desc: "Combined mean rating" },
    { tag: "combined_mean_pct", desc: "Combined mean (% of maximum)" },
    { tag: "supporting_measure_text", desc: "Supporting measure paragraph" },
    { tag: "comparison", desc: "Comparison rows", table: true, loop: [
      { tag: "label", desc: "Item" },
      { tag: "values", desc: "Values (joined with | )" },
    ] },
    { tag: "target_line", desc: "Target level sentence" },
    { tag: "conclusion", desc: "Conclusion paragraph", required: true },
    { tag: "analysis", desc: "Analysis bullets", loop: [{ tag: "text", desc: "Bullet" }] },
    { tag: "cqi_actions", desc: "CQI actions (with CQI items and excluded sections)", loop: [{ tag: "text", desc: "Action" }] },
    { tag: "signatories", desc: "Signatories", loop: [
      { tag: "label", desc: "e.g. Prepared by:" },
      { tag: "name", desc: "Name" },
      { tag: "title", desc: "Title" },
    ] },
    { tag: "sig.prepared_by.name", desc: "A signatory by its label: sig.<label in snake_case>.name / .title" },
    { tag: "footer_text", desc: "Footer text" },
  ],
  cqi_form: [
    ...COMMON,
    { tag: "title", desc: "Item title" },
    ...(["student_outcome", "competition", "accreditation", "advisory_board", "benchmarking", "linkage", "others"] as const).map((k) => ({ tag: `src.${k}`, desc: `☑ or ☐ for ${k.replace(/_/g, " ")}` })),
    { tag: "others_specify", desc: "Others (specify)" },
    { tag: "current_state", desc: "Current state/condition/practice", required: true },
    { tag: "particulars", desc: "Particulars", required: true },
    { tag: "needed_resources", desc: "Needed resource/s" },
    { tag: "target_date", desc: "Implementation target date" },
    { tag: "responsible", desc: "Responsible" },
    { tag: "expected_outcome", desc: "Expected outcome/benefits" },
    { tag: "prepared_by.name", desc: "Prepared by" },
    { tag: "date_prepared", desc: "Date prepared" },
    { tag: "endorsed_by.name", desc: "Endorsed by" },
    { tag: "date_endorsed", desc: "Date endorsed" },
    ...(["approval", "disapproval", "revision", "deferment"] as const).map((k) => ({ tag: `action.${k}`, desc: `☑ or ☐ for For ${k.charAt(0).toUpperCase()}${k.slice(1)}` })),
    { tag: "recommended_by.name", desc: "Recommended by" },
    { tag: "approved_by.name", desc: "Approved by" },
    { tag: "date_approved", desc: "Date approved" },
    { tag: "status", desc: "Workflow status" },
    { tag: "revision_status", desc: "Revision status/date (Settings)" },
  ],
  curriculum_map: [
    ...COMMON,
    { tag: "sos", desc: "Student outcomes", loop: [
      { tag: "number", desc: "SO number" },
      { tag: "statement", desc: "Statement" },
    ] },
    { tag: "courses", desc: "Course rows", required: true, table: true, loop: [
      { tag: "year_group", desc: "Year level / term group" },
      { tag: "code", desc: "Course code" },
      { tag: "title", desc: "Course title" },
      { tag: "levels", desc: "I/E/D per SO (joined with | )" },
      { tag: "so1", desc: "Level for SO 1 (so1 ... so9)" },
      { tag: "syllabus_url", desc: "Syllabus link" },
      { tag: "wlap_url", desc: "WLAP link" },
      { tag: "lab_url", desc: "Lab manual link" },
    ] },
    { tag: "names", desc: "Names printed under the map (if switched on)", loop: [{ tag: "name", desc: "Name" }] },
  ],
  co_report: [
    ...COMMON,
    { tag: "proposed_label", desc: '"Proposed format – upload your template to replace it" (empty in your own template)' },
    { tag: "course.code", desc: "Course code", required: true },
    { tag: "course.title", desc: "Course title" },
    { tag: "section.label", desc: "Section" },
    { tag: "faculty.name", desc: "Faculty" },
    { tag: "passing_pct", desc: "Passing %" },
    { tag: "target_pct", desc: "Target %" },
    { tag: "cos", desc: "One row per CO", required: true, table: true, loop: [
      { tag: "code", desc: "CO code" },
      { tag: "statement", desc: "Statement" },
      { tag: "assessments", desc: "Assessments tagged to it" },
      { tag: "max_points", desc: "Total max points" },
      { tag: "n", desc: "Students scored" },
      { tag: "met", desc: "Students meeting it" },
      { tag: "met_pct", desc: "% meeting it" },
      { tag: "mean_score_pct", desc: "Mean score %" },
      { tag: "verdict", desc: "Met / Not met" },
    ] },
    { tag: "students", desc: "Student rows", table: true, loop: [
      { tag: "no", desc: "No." },
      { tag: "display_name", desc: "Name" },
      { tag: "scores", desc: "CO scores (joined with | )" },
      { tag: "co_scores", desc: "CO scores", loop: [{ tag: "pct", desc: "Score %" }] },
    ] },
    { tag: "analysis", desc: "Analysis" },
    { tag: "actions", desc: "Improvement actions" },
  ],
};

/** The top-level names a template must use somewhere, per type (a warning only). */
export const requiredTags = (t: TemplateType) => FIELDS[t].filter((f) => f.required).map((f) => f.tag);

// ---- Data builders ----

export type Common = { institutionName: string; campus: string; college: string; department: string; programCode: string; programName: string; term: string; docCode: string };
const dateText = (d: Date | null | undefined) => (d ? d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }) : "");
const common = (c: Common) => ({
  institution: { name: c.institutionName, campus: c.campus, college: c.college, department: c.department },
  program: { code: c.programCode, name: c.programName },
  term: { label: c.term },
  generated_at: dateText(new Date()),
  doc: { code: c.docCode },
});
const texts = (xs: string[]) => xs.map((text) => ({ text }));
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

export function soReportData(c: Common, rep: SoReport, n: Narratives, o: { draft: boolean; figures: { doa: string; verdict: string; target: string; combinedMean: string; combinedMeanPct: string } }) {
  const t1 = rep.table1.slice(0, -1);
  return {
    ...common(c),
    draft: o.draft ? "DRAFT – not yet approved" : "",
    so: { number: rep.so.number, statement: rep.so.statement, statement_lower: rep.so.statement.charAt(0).toLowerCase() + rep.so.statement.slice(1) },
    courses: rep.blocks.map((b) => ({
      code: b.courseCode,
      lines: texts(b.lines),
      pi_headers: b.pis.join(" | "),
      students: b.rows.flatMap((r, i) => {
        if ("group" in r) return [];
        const group = [...b.rows.slice(0, i)].reverse().find((x) => "group" in x) as { group: string } | undefined;
        return [{ no: r.no, display_name: r.name, section: group?.group ?? "", ratings: r.ratings.map((value) => ({ value })) }];
      }),
      pis: b.stats.map((s, j) => ({
        no: j + 1,
        header: b.pis[j],
        n: s.n,
        P: s.P,
        pct: pct(s.pct),
        mean: b.summary[3][j],
        mean_pct: pct(s.meanPct),
        unsat: s.unsat,
        at_threshold: s.atThreshold,
        at_threshold_pct: pct(s.atThresholdPct),
      })),
      analyses: b.parts.map((p) => ({ heading: p.heading, intro: p.intro, pi_list: texts(p.piList), paragraphs: texts(p.piParagraphs) })),
      conclusion: n.conclusions[b.key] ?? "",
    })),
    sources: t1.map(([label, N, X, nn, nX]) => ({ label, N, X, n: nn, nX })),
    sum_nX: rep.table1.at(-1)?.[1] ?? "",
    formula: rep.formula,
    solution: texts(rep.solution),
    degree_of_attainment: o.figures.doa,
    verdict: o.figures.verdict,
    target_pct: o.figures.target,
    combined_mean: o.figures.combinedMean,
    combined_mean_pct: o.figures.combinedMeanPct,
    supporting_measure_text: rep.supportingMeasure,
    comparison: rep.comparison.map(([label, ...v]) => ({ label, values: v.join(" | ") })),
    target_line: rep.targetLine,
    conclusion: rep.conclusion,
    analysis: texts(n.analysis),
    cqi_actions: texts([...n.cqiActions, ...rep.exclusions]),
    signatories: rep.signatories,
    sig: Object.fromEntries(rep.signatories.map((s) => [slug(s.label.replace(/:$/, "")), s])),
    footer_text: rep.footer,
  };
}

type CqiLike = {
  title: string;
  sources: string[];
  othersSpecify: string;
  currentState: string;
  particulars: string;
  neededResources: string;
  targetDate: string;
  responsible: string;
  expectedOutcome: string;
  recommendedAction: string | null;
  status: string;
  preparedAt: Date;
  endorsedAt: Date | null;
  approvedAt: Date | null;
};
const box = (on: boolean) => (on ? "☑" : "☐");

export function cqiData(c: Common, item: CqiLike, people: { preparedBy: string; endorsedBy: string; recommendedBy: string; approvedBy: string }, revision: string) {
  const src = Object.fromEntries(["student_outcome", "competition", "accreditation", "advisory_board", "benchmarking", "linkage", "others"].map((k) => [k, box(item.sources.includes(k))]));
  const action = Object.fromEntries(["approval", "disapproval", "revision", "deferment"].map((k) => [k, box(item.recommendedAction === k)]));
  return {
    ...common(c),
    title: item.title,
    src,
    others_specify: item.othersSpecify,
    current_state: item.currentState,
    particulars: item.particulars,
    needed_resources: item.neededResources,
    target_date: item.targetDate,
    responsible: item.responsible,
    expected_outcome: item.expectedOutcome,
    prepared_by: { name: people.preparedBy },
    date_prepared: dateText(item.preparedAt),
    endorsed_by: { name: people.endorsedBy },
    date_endorsed: dateText(item.endorsedAt),
    action,
    recommended_by: { name: people.recommendedBy },
    approved_by: { name: people.approvedBy },
    date_approved: dateText(item.approvedAt),
    status: item.status,
    revision_status: revision,
  };
}

type MapLike = {
  sos: { number: number; statement: string }[];
  courses: { yearGroup: string; code: string; title: string; levels: Record<number, string>; syllabusUrl: string | null; wlapUrl: string | null; labManualUrl: string | null }[];
};

export function curriculumMapData(c: Common, cur: MapLike, names: string[]) {
  return {
    ...common(c),
    sos: cur.sos.map((s) => ({ number: s.number, statement: s.statement })),
    courses: cur.courses.map((x) => ({
      year_group: x.yearGroup,
      code: x.code,
      title: x.title,
      levels: cur.sos.map((s) => x.levels[s.number] ?? "").join(" | "),
      ...Object.fromEntries(cur.sos.map((s) => [`so${s.number}`, x.levels[s.number] ?? ""])),
      syllabus_url: x.syllabusUrl ?? "",
      wlap_url: x.wlapUrl ?? "",
      lab_url: x.labManualUrl ?? "",
    })),
    names: names.map((name) => ({ name })),
  };
}

export type CoReportInput = {
  course: { code: string; title: string };
  section: string;
  faculty: string;
  passing: number;
  target: number;
  result: CoResult;
  analysis: string;
  actions: string;
};

export function coReportData(c: Common, d: CoReportInput, o: { proposed: boolean }) {
  return {
    ...common(c),
    proposed_label: o.proposed ? "Proposed format – upload your template to replace it" : "",
    course: d.course,
    section: { label: d.section },
    faculty: { name: d.faculty },
    passing_pct: d.passing,
    target_pct: d.target,
    cos: d.result.cos.map((x) => ({
      code: x.code,
      statement: x.statement,
      assessments: x.assessments.join(", "),
      max_points: x.maxPoints,
      n: x.n,
      met: x.met,
      met_pct: pct(x.metPct),
      mean_score_pct: pct(x.meanScorePct),
      verdict: x.verdict,
    })),
    students: d.result.students.map((s, i) => ({ no: i + 1, display_name: s.name, scores: s.scores.map(pct).join(" | "), co_scores: s.scores.map((q) => ({ pct: pct(q) })) })),
    analysis: d.analysis,
    actions: d.actions,
  };
}

import { AlignmentType, Document, Packer, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType } from "docx";
import type { coReportData } from "@/lib/template-fields";

// The proposed "Course Outcome Assessment Report" (MASTER_PROMPT 3.4: the school has no format). Letter, Arial,
// built from the same data an uploaded template gets, so both show the same numbers.
type Data = ReturnType<typeof coReportData>;

const run = (text: string, o: { bold?: boolean; italics?: boolean; size?: number; color?: string } = {}) =>
  new TextRun({ text, font: "Arial", size: (o.size ?? 10) * 2, bold: o.bold, italics: o.italics, color: o.color });
const para = (children: TextRun[], o: { center?: boolean; after?: number } = {}) =>
  new Paragraph({ children, alignment: o.center ? AlignmentType.CENTER : AlignmentType.LEFT, spacing: { after: o.after ?? 80 } });
const lines = (t: string) => (t.trim() ? t.split(/\r?\n/).map((l) => para([run(l)])) : [para([run("—")])]);
const HEAD = "D9E2F3";
const cell = (text: string, o: { bold?: boolean; fill?: string; center?: boolean } = {}) =>
  new TableCell({ children: [para([run(text, { bold: o.bold, size: 9 })], { center: o.center, after: 0 })], shading: o.fill ? { type: ShadingType.CLEAR, color: "auto", fill: o.fill } : undefined });
const table = (head: string[], rows: string[][]) =>
  new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({ tableHeader: true, children: head.map((h) => cell(h, { bold: true, fill: HEAD, center: true })) }),
      ...rows.map((r) => new TableRow({ cantSplit: true, children: r.map((v, i) => cell(v, { center: i > 0 && v.length < 12 })) })),
    ],
  });

export async function buildCoReportDocx(d: Data): Promise<Buffer> {
  const inst = `${d.institution.name}${d.institution.campus ? ` – ${d.institution.campus}` : ""}`.toUpperCase();
  const children = [
    ...(d.proposed_label ? [para([run(d.proposed_label, { italics: true, size: 8, color: "7F7F7F" })], { center: true })] : []),
    para([run(inst, { bold: true, size: 12 })], { center: true, after: 0 }),
    para([run(`${d.institution.college}${d.institution.department ? ` – ${d.institution.department}` : ""}`)], { center: true }),
    para([run("Course Outcome Assessment Report", { bold: true, size: 12 })], { center: true, after: 200 }),
    para([run("Course: ", { bold: true }), run(`${d.course.code} – ${d.course.title}`)], { after: 0 }),
    para([run("Section: ", { bold: true }), run(d.section.label), run("    Faculty: ", { bold: true }), run(d.faculty.name || "—")], { after: 0 }),
    para([run("Program: ", { bold: true }), run(d.program.name)], { after: 0 }),
    para([run("Term: ", { bold: true }), run(d.term.label)]),
    para([run(`A student meets a course outcome with a score of ${d.passing_pct}% or higher (points earned ÷ maximum points of the assessments tagged to the CO). A CO is met when at least ${d.target_pct}% of the students scored on it meet it.`)], { after: 160 }),
    para([run("Table 1. Course outcome attainment", { bold: true })]),
    table(
      ["CO", "Statement", "Assessments", "Max points", "n", "Met", "% met", "Mean score", "Result"],
      d.cos.map((c) => [c.code, c.statement, c.assessments || "—", String(c.max_points), String(c.n), String(c.met), c.met_pct, c.mean_score_pct, c.verdict]),
    ),
    para([], { after: 160 }),
    para([run("Table 2. Student CO scores", { bold: true })]),
    table(["No.", "Student", ...d.cos.map((c) => c.code)], d.students.map((s) => [String(s.no), s.display_name, ...s.co_scores.map((x) => x.pct)])),
    para([], { after: 160 }),
    para([run("Analysis", { bold: true })]),
    ...lines(d.analysis),
    para([run("Improvement actions", { bold: true })]),
    ...lines(d.actions),
    para([], { after: 400 }),
    para([run("Prepared by:", { bold: true })], { after: 360 }),
    para([run(d.faculty.name || "________________________", { bold: true })], { after: 0 }),
    para([run("Faculty", { size: 8 })], { after: 300 }),
    para([run("Reviewed by:", { bold: true })], { after: 360 }),
    para([run("________________________", { bold: true })], { after: 0 }),
    para([run("Program Chair", { size: 8 })]),
  ];
  const doc = new Document({
    sections: [{ properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1080, bottom: 1080, left: 1080, right: 1080 } } }, children }],
  });
  return Packer.toBuffer(doc);
}

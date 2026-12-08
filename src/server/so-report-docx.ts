import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  LevelFormat,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  VerticalMergeType,
  WidthType,
} from "docx";
import type { Narratives, SoReport } from "@/lib/so-report";
import type { DB } from "@/db";
import { soReportData } from "@/lib/template-fields";
import type { reportView } from "./reports";
import type { Settings } from "./settings";
import { commonOf, renderReport, soFigures } from "./templates";

// Default template, from the 2nd Sem references (Step 0): Letter, 0.75 in margins, Arial; header 12/10/11 pt;
// body 10 pt justified; tables 8 pt with fills D9E2F3 (header), EDEDED (section rows), F2F2F2 (summary rows)
// and FCE4D6 on Unsatisfactory ratings; calculation section on a new page; footer "SO n Assessment Report – term | Page n".
const FONT = "Arial";
const WIDTH = 10080; // 7 in of text width, in twips
const FILL = { head: "D9E2F3", group: "EDEDED", summary: "F2F2F2", unsat: "FCE4D6" };

type RunOpts = { bold?: boolean; italics?: boolean; size?: number; color?: string };
const run = (text: string, o: RunOpts = {}) => new TextRun({ text, font: FONT, size: (o.size ?? 10) * 2, bold: o.bold, italics: o.italics, color: o.color });
type ParaOpts = RunOpts & { align?: "center" | "justify" | "left"; after?: number; before?: number; pageBreak?: boolean; bullet?: boolean; keepNext?: boolean };
function para(content: string | TextRun[], o: ParaOpts = {}) {
  return new Paragraph({
    alignment: o.align === "center" ? AlignmentType.CENTER : o.align === "justify" ? AlignmentType.JUSTIFIED : AlignmentType.LEFT,
    spacing: { after: o.after ?? 80, before: o.before ?? 0 },
    pageBreakBefore: o.pageBreak,
    keepNext: o.keepNext,
    numbering: o.bullet ? { reference: "bullets", level: 0 } : undefined,
    children: typeof content === "string" ? [run(content, o)] : content,
  });
}
/** "Label: rest" with the label in bold, as in the references. */
const labelled = (text: string, o: ParaOpts = {}) => {
  const i = text.indexOf(": ");
  return i < 0 ? para(text, o) : para([run(text.slice(0, i + 1), { bold: true }), run(text.slice(i + 1))], o);
};

function cell(text: string | Paragraph[], o: { width: number; fill?: string; span?: number; merge?: "restart" | "continue"; bold?: boolean; align?: "center" | "left" }) {
  return new TableCell({
    width: { size: o.width, type: WidthType.DXA },
    columnSpan: o.span,
    verticalMerge: o.merge === "restart" ? VerticalMergeType.RESTART : o.merge === "continue" ? VerticalMergeType.CONTINUE : undefined,
    verticalAlign: VerticalAlign.CENTER,
    shading: o.fill ? { type: ShadingType.CLEAR, color: "auto", fill: o.fill } : undefined,
    margins: { left: 60, right: 60, top: 20, bottom: 20 },
    children: typeof text === "string" ? [para(text, { size: 8, bold: o.bold, align: o.align ?? "center", after: 0 })] : text,
  });
}
const table = (rows: TableRow[], widths: number[]) => new Table({ rows, width: { size: WIDTH, type: WidthType.DXA }, columnWidths: widths });
const split = (first: number, n: number) => [first, ...Array.from({ length: n }, () => Math.floor((WIDTH - first) / Math.max(n, 1)))];

function studentTable(b: SoReport["blocks"][number]) {
  const k = b.pis.length;
  const w = split(3280, k);
  const rows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      children: [cell("Students", { width: w[0], fill: FILL.head, bold: true, merge: "restart" }), cell("Performance Indicators", { width: WIDTH - w[0], span: k, fill: FILL.head, bold: true })],
    }),
    new TableRow({
      tableHeader: true,
      children: [cell("", { width: w[0], fill: FILL.head, merge: "continue" }), ...b.pis.map((p, j) => cell(p, { width: w[j + 1], fill: FILL.head, bold: true }))],
    }),
  ];
  for (const r of b.rows)
    rows.push(
      "group" in r
        ? new TableRow({ children: [cell(r.group, { width: WIDTH, span: k + 1, fill: FILL.group, bold: true, align: "left" })] })
        : new TableRow({
            cantSplit: true,
            children: [
              cell(`${r.no}. ${r.name}`, { width: w[0], align: "left" }),
              ...r.ratings.map((v, j) => cell(v, { width: w[j + 1], fill: r.unsat[j] ? FILL.unsat : undefined })),
            ],
          }),
    );
  ["Actual no. of students who were assessed for a given PI (n)", "Actual no. of students who got a satisfactory rating and higher (P)", "Percentage of students who got a satisfactory rating and higher (P/n)", "Mean rating (6-point scale)", "Mean rating (% of maximum score)"].forEach((label, i) =>
    rows.push(new TableRow({ cantSplit: true, children: [cell(label, { width: w[0], fill: FILL.summary, bold: true, align: "left" }), ...b.summary[i].map((v, j) => cell(v, { width: w[j + 1], fill: FILL.summary, bold: true }))] })),
  );
  return table(rows, w);
}

function simpleTable(head: string[], body: string[][], widths: number[], o: { lastRowBold?: boolean } = {}) {
  return table(
    [
      new TableRow({ tableHeader: true, children: head.map((h, i) => cell(h, { width: widths[i], fill: FILL.head, bold: true, align: i ? "center" : "left" })) }),
      ...body.map(
        (row, r) =>
          new TableRow({
            cantSplit: true,
            children:
              row.length < head.length // Σ row: label across all but the last column
                ? [cell(row[0], { width: widths.slice(0, -1).reduce((a, b) => a + b, 0), span: head.length - 1, bold: true, align: "left", fill: FILL.summary }), cell(row[1], { width: widths.at(-1)!, bold: true, fill: FILL.summary })]
                : row.map((v, i) => cell(v, { width: widths[i], align: i ? "center" : "left", bold: o.lastRowBold && r === body.length - 1, fill: o.lastRowBold && r === body.length - 1 ? FILL.summary : undefined })),
          }),
      ),
    ],
    widths,
  );
}

function comparisonTable(rep: SoReport) {
  const n = rep.comparisonHead.length - 1;
  const w = split(1800, 2 * n);
  const rows = [
    new TableRow({
      tableHeader: true,
      children: [cell("Comparison Item", { width: w[0], fill: FILL.head, bold: true, align: "left" }), ...rep.comparisonHead.slice(1).map((h) => cell(h, { width: w[1] * 2, span: 2, fill: FILL.head, bold: true }))],
    }),
    new TableRow({
      tableHeader: true,
      children: [cell("", { width: w[0], fill: FILL.head }), ...Array.from({ length: n }).flatMap(() => [cell("% Satisfactory", { width: w[1], fill: FILL.head, bold: true }), cell("Mean (%)", { width: w[1], fill: FILL.head, bold: true })])],
    }),
    ...rep.comparison.map((row, r) => {
      const last = r === rep.comparison.length - 1;
      return new TableRow({ children: row.map((v, i) => cell(v, { width: w[i], align: i ? "center" : "left", bold: last, fill: last ? FILL.summary : undefined })) });
    }),
  ];
  return table(rows, w);
}

const NONE = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
function signatories(rep: SoReport) {
  const s = rep.signatories;
  if (!s.length) return [];
  const w = Math.floor(WIDTH / s.length);
  return [
    new Table({
      width: { size: WIDTH, type: WidthType.DXA },
      columnWidths: s.map(() => w),
      borders: { top: NONE, bottom: NONE, left: NONE, right: NONE, insideHorizontal: NONE, insideVertical: NONE },
      rows: [
        new TableRow({
          children: s.map(
            (x) =>
              new TableCell({
                width: { size: w, type: WidthType.DXA },
                children: [para(x.label, { after: 360 }), para(x.name, { bold: true, after: 0 }), para(x.title, { after: 0 })],
              }),
          ),
        }),
      ],
    }),
  ];
}

export async function buildSoReportDocx(settings: Settings, rep: SoReport, narr: Narratives, o: { draft: boolean }): Promise<Buffer> {
  const body: (Paragraph | Table)[] = [];
  if (o.draft) body.push(para("DRAFT – not yet approved", { italics: true, size: 8, color: "C00000", align: "center" }));
  body.push(
    para(`${settings.institutionName}${settings.campus ? ` – ${settings.campus}` : ""}`.toUpperCase(), { bold: true, size: 12, align: "center", after: 0 }),
    para(`${settings.college}${rep.department ? ` – ${rep.department}` : ""}`, { align: "center", after: 0 }),
    para("Summary Result of Student Assessment", { bold: true, size: 11, align: "center", after: 240 }),
  );

  rep.blocks.forEach((b, i) => {
    b.lines.forEach((l, k) => body.push(labelled(l, { before: i && !k ? 240 : 0, after: 40, keepNext: true })));
    body.push(studentTable(b));
    b.parts.forEach((p, k) => {
      body.push(para(p.heading, { bold: true, before: k ? 160 : 200, keepNext: true }));
      body.push(para(p.intro, { align: "justify" }));
      p.piList.forEach((t) => body.push(para(t, { after: 20 })));
      p.piParagraphs.forEach((t, j) => body.push(para(t, { align: "justify", before: j ? 0 : 80 })));
    });
    const c = narr.conclusions[b.key];
    if (c) body.push(para(c, { align: "justify" }));
  });

  body.push(
    para("Calculation of Degree of Attainment of Student Outcomes", { bold: true, size: 11, align: "center", pageBreak: true, after: 0 }),
    para(rep.term, { bold: true, size: 11, align: "center" }),
    labelled(`Student Outcome (${rep.so.number}): ${rep.so.statement}`, { after: 160 }),
    simpleTable(
      ["Sources of Data", "Actual Class Size (N)", "Level of Importance (Xᵢ)", "Actual no. of students who were assessed for a given PI (nᵢ)", "Virtual Class Size (nᵢXᵢ)"],
      rep.table1,
      [3480, 1500, 1500, 2100, 1500],
    ),
  );
  for (const t of rep.piTables)
    body.push(
      para("", { after: 120 }),
      simpleTable([t.label, "Performance Indicator", "Weight (Wᵢⱼ)", "Actual no. of students who were assessed for a given PI (n)", "Actual no. of students who got satisfactory rating and higher (P)"], t.rows, [3480, 1500, 1500, 1800, 1800]),
    );
  body.push(
    para("Formula:", { bold: true, before: 200 }),
    para(rep.formula),
    para("Solution:", { bold: true }),
    ...rep.solution.map((l) => para(l, { after: 40 })),
    labelled(rep.supportingMeasure, { align: "justify", before: 160 }),
    para(rep.comparisonTitle, { bold: true, before: 160, keepNext: true }),
    comparisonTable(rep),
    labelled(rep.targetLine, { align: "justify", before: 200 }),
    para([run("Conclusion: ", { bold: true }), run(rep.conclusion)], { align: "justify" }),
  );
  if (narr.analysis.length) body.push(para("Analysis:", { bold: true, before: 120 }), ...narr.analysis.map((t) => para(t, { align: "justify", bullet: true })));
  const cqi = [...narr.cqiActions, ...rep.exclusions];
  if (cqi.length) body.push(para("Continuous Quality Improvement (CQI) Actions:", { bold: true, before: 120 }), ...cqi.map((t) => para(t, { align: "justify", bullet: true })));
  body.push(para("", { after: 240 }), ...signatories(rep));

  const doc = new Document({
    creator: "OBE Assess",
    title: rep.footer,
    numbering: {
      config: [{ reference: "bullets", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 360, hanging: 260 } } } }] }],
    },
    sections: [
      {
        properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1080, bottom: 1080, left: 1080, right: 1080 } } },
        footers: {
          default: new Footer({
            children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [run(`${rep.footer}   |   Page `, { size: 8 }), new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 16 })] })],
          }),
        },
        children: body,
      },
    ],
  });
  return Packer.toBuffer(doc);
}

export const reportFileName = (program: string, so: number, term: string) => `${program} SO${so} Assessment Report ${term}.docx`.replace(/[^\w .-]/g, "");

/** The report with the program's uploaded template if there is one (approved reports: the version they were approved with). */
export async function renderSoReport(db: DB, settings: Settings, programId: number, v: NonNullable<Awaited<ReturnType<typeof reportView>>>) {
  const approved = v.status === "approved";
  return renderReport(
    db,
    "so_report",
    programId,
    () => soReportData(commonOf(settings, v.data.program, v.data.term, settings.documentCodes.soReport), v.report, v.exportNarratives, { draft: !approved, figures: soFigures(v.result) }),
    () => buildSoReportDocx(settings, v.report, v.exportNarratives, { draft: !approved }),
    approved ? (v.row?.approvedTemplateId ?? null) : undefined,
  );
}

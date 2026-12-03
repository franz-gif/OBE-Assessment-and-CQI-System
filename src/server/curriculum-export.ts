import {
  AlignmentType,
  Document,
  ExternalHyperlink,
  Packer,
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
import type { Curriculum } from "./curriculum";
import type { Settings } from "./settings";
import type { Program } from "./programs";

// Layout of the reference "Mapping of the BSIT Curriculum..." DOCX (MASTER_PROMPT 3.3, verified in Step 0):
// Letter portrait, 1 in margins, Arial Narrow; Year Level cells merged down with an orange fill.
const FONT = "Arial Narrow";
const ORANGE = "FF9900";
const TOTAL = 9360; // 6.5 in of text width, in twips

const run = (text: string, size: number, bold = false) => new TextRun({ text, font: FONT, size: size * 2, bold });
const para = (text: string, size: number, opts: { bold?: boolean; center?: boolean } = {}) =>
  new Paragraph({ alignment: opts.center ? AlignmentType.CENTER : AlignmentType.LEFT, children: [run(text, size, opts.bold)] });

function cell(children: Paragraph[], o: { merge?: "restart" | "continue"; span?: number; fill?: string; width: number }) {
  return new TableCell({
    children,
    width: { size: o.width, type: WidthType.DXA },
    columnSpan: o.span,
    verticalMerge: o.merge === "restart" ? VerticalMergeType.RESTART : o.merge === "continue" ? VerticalMergeType.CONTINUE : undefined,
    verticalAlign: VerticalAlign.CENTER,
    shading: o.fill ? { type: ShadingType.CLEAR, color: "auto", fill: o.fill } : undefined,
  });
}

const link = (url: string | null) =>
  new Paragraph({
    alignment: AlignmentType.CENTER,
    children: url ? [new ExternalHyperlink({ link: url, children: [new TextRun({ text: "Link", font: FONT, size: 20, style: "Hyperlink" })] })] : [],
  });

export async function buildCurriculumMapDocx(s: Settings, prog: Program, cur: Curriculum): Promise<Buffer> {
  const soNums = cur.sos.map((x) => x.number);
  const W = { year: 1300, course: 2800, link: 893 };
  const soW = Math.floor((TOTAL - W.year - W.course - 3 * W.link) / Math.max(soNums.length, 1));
  const widths = [W.year, W.course, ...soNums.map(() => soW), W.link, W.link, W.link];

  const head = (text: string, width: number, merge?: "restart" | "continue", span?: number) =>
    cell([para(text, 12, { bold: true, center: true })], { width, merge, span });

  const rows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      children: [
        head("Year Level", W.year, "restart"),
        head("Courses", W.course, "restart"),
        head("Student Outcomes", soW * soNums.length, undefined, soNums.length),
        head("Syllabi Links", W.link, "restart"),
        head("WLAP Links", W.link, "restart"),
        head("Lab Manuals", W.link, "restart"),
      ],
    }),
    new TableRow({
      tableHeader: true,
      children: [
        head("", W.year, "continue"),
        head("", W.course, "continue"),
        ...soNums.map((n) => head(String(n), soW)),
        head("", W.link, "continue"),
        head("", W.link, "continue"),
        head("", W.link, "continue"),
      ],
    }),
  ];

  let prev = "";
  for (const c of cur.courses) {
    const first = c.yearGroup !== prev;
    prev = c.yearGroup;
    rows.push(
      new TableRow({
        children: [
          cell([para(first ? c.yearGroup : "", 12, { center: true })], { width: W.year, merge: first ? "restart" : "continue", fill: ORANGE }),
          cell([para(`${c.code} ${c.title}`, 12)], { width: W.course }),
          ...soNums.map((n) => cell([para(c.levels[n] ?? "", 14, { center: true })], { width: soW })),
          cell([link(c.syllabusUrl)], { width: W.link }),
          cell([link(c.wlapUrl)], { width: W.link }),
          cell([link(c.labManualUrl)], { width: W.link }),
        ],
      }),
    );
  }

  const top = [s.institutionName, s.campus].filter(Boolean).join(" - ").toUpperCase();
  const doc = new Document({
    styles: { default: { document: { run: { font: FONT, size: 24 } } } },
    sections: [
      {
        properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 } } },
        children: [
          para(top, 12, { bold: true, center: true }),
          para(prog.department || prog.name, 12, { bold: true, center: true }),
          para(`Mapping of the ${prog.code} Curriculum to the Attainment of Student Outcomes and`, 12, { bold: true, center: true }),
          para("WLAP/Syllabi Links", 12, { bold: true, center: true }),
          new Paragraph({ children: [] }),
          new Table({ rows, width: { size: TOTAL, type: WidthType.DXA }, columnWidths: widths }),
          new Paragraph({ children: [] }),
          para("Legend:  I - Introductory", 14, { bold: true }),
          para("            E - Enabling", 14, { bold: true }),
          para("            D - Demonstrative", 14, { bold: true }),
          ...(prog.printMapNames && prog.mapNames.length ? [new Paragraph({ children: [] }), ...prog.mapNames.map((n) => para(n, 12, { bold: true }))] : []),
        ],
      },
    ],
  });
  return Packer.toBuffer(doc);
}

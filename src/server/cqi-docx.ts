import { AlignmentType, Document, Footer, Packer, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType } from "docx";
import type { CqiSource } from "@/db/schema";
import type { CqiItem } from "./cqi";
import type { Settings } from "./settings";

// Default CQI Form template (MASTER_PROMPT 3.2, Step 0 notes): code top-right outside the box; one bordered box with
// the title, a 3-column Source of Improvement checkbox grid, grey bands "CURRENT STATE/CONDITION/PRACTICE" and
// "RECOMMENDED IMPROVEMENT" (over the table), one tall row of improvements, signature rows, Recommended Action 2x2,
// footer "Revision Status / Date" bottom-right. Letter, Arial.
const FONT = "Arial";
const WIDTH = 10080;
const COL = WIDTH / 12;
const BAND = "D9D9D9";
const box = (on: boolean) => (on ? "☑" : "☐");

const run = (text: string, o: { bold?: boolean; italics?: boolean; size?: number; smallCaps?: boolean } = {}) =>
  new TextRun({ text, font: FONT, size: (o.size ?? 9) * 2, bold: o.bold, italics: o.italics, smallCaps: o.smallCaps });
const para = (children: TextRun[] | string, o: { center?: boolean; right?: boolean; after?: number } = {}) =>
  new Paragraph({
    alignment: o.center ? AlignmentType.CENTER : o.right ? AlignmentType.RIGHT : AlignmentType.LEFT,
    spacing: { after: o.after ?? 40 },
    children: typeof children === "string" ? [run(children)] : children,
  });
/** Multi-line text as paragraphs (people write several improvements in the one row). */
const lines = (text: string) => (text.trim() ? text.split(/\r?\n/).map((l) => para(l)) : [para("")]);

const cell = (span: number, children: Paragraph[], fill?: string) =>
  new TableCell({
    columnSpan: span,
    width: { size: COL * span, type: WidthType.DXA },
    shading: fill ? { type: ShadingType.CLEAR, color: "auto", fill } : undefined,
    margins: { left: 80, right: 80, top: 40, bottom: 40 },
    children,
  });
const row = (cells: TableCell[], height?: number) => new TableRow({ children: cells, height: height ? { value: height, rule: "atLeast" } : undefined });

export type CqiPeople = { preparedBy: string; endorsedBy: string; recommendedBy: string; approvedBy: string };

export async function buildCqiDocx(s: Settings, item: CqiItem, people: CqiPeople): Promise<Buffer> {
  const has = (k: CqiSource) => item.sources.includes(k);
  const date = (d: Date | null) => (d ? d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }) : "");
  const check = (k: CqiSource, label: string) => para([run(`${box(has(k))} ${label}`)]);
  const act = (a: NonNullable<CqiItem["recommendedAction"]>, label: string) => run(`${box(item.recommendedAction === a)} ${label}    `);
  const sig = (label: string, name: string, sub: string) => [para([run(label, { bold: true })], { after: 240 }), para([run(name, { bold: true })], { center: true, after: 0 }), para([run(sub, { size: 7 })], { center: true })];

  const table = new Table({
    width: { size: WIDTH, type: WidthType.DXA },
    columnWidths: Array.from({ length: 12 }, () => COL),
    rows: [
      row([cell(12, [para([run("CONTINUOUS QUALITY IMPROVEMENT (CQI) FORM", { bold: true, size: 12 })], { center: true })])]),
      row([cell(12, [para([run("SOURCE OF IMPROVEMENT", { bold: true })])])]),
      row([
        cell(4, [check("student_outcome", "Student Outcome"), check("competition", "Competition/Contest"), para([run(`${box(has("others"))} Others (specify) `), run(item.othersSpecify || "____________", { bold: !!item.othersSpecify })])]),
        cell(4, [check("accreditation", "Accreditation/Certification"), check("advisory_board", "Advisory Board")]),
        cell(4, [check("benchmarking", "Benchmarking Visit"), check("linkage", "Linkage")]),
      ]),
      row([cell(12, [para([run("Please check and attach a summary report on the assessment and evaluation conducted.", { italics: true, size: 8 })])])]),
      row([cell(12, [para([run("CURRENT STATE/CONDITION/PRACTICE", { bold: true, smallCaps: true })], { center: true })], BAND)]),
      row([cell(12, lines(item.currentState))], 1200),
      row([cell(12, [para([run("RECOMMENDED IMPROVEMENT", { bold: true, smallCaps: true })], { center: true })], BAND)]),
      row(
        [
          ["Particulars", 3],
          ["Needed Resource/s (if any)", 2],
          ["Implementation Target Date", 2],
          ["Responsible", 2],
          ["Expected Outcome/Benefits", 3],
        ].map(([t, n]) => cell(n as number, [para([run(t as string, { bold: true })], { center: true })])),
      ),
      row(
        [
          [item.particulars, 3],
          [item.neededResources, 2],
          [item.targetDate, 2],
          [item.responsible, 2],
          [item.expectedOutcome, 3],
        ].map(([t, n]) => cell(n as number, lines(t as string))),
        3600,
      ),
      row([
        cell(3, sig("Prepared by:", people.preparedBy, "Signature over Printed Name")),
        cell(3, [para([run("Date Prepared:", { bold: true })], { after: 240 }), para(date(item.preparedAt), { center: true })]),
        cell(3, sig("Endorsed by:", people.endorsedBy, "Department/Office Head")),
        cell(3, [para([run("Date Submitted:", { bold: true })], { after: 240 }), para(date(item.endorsedAt), { center: true })]),
      ]),
      row([
        cell(4, [
          para([run("Recommended Action:", { bold: true })]),
          para([act("approval", "For Approval"), act("disapproval", "For Disapproval")]),
          para([act("revision", "For Revision"), act("deferment", "For Deferment")]),
        ]),
        cell(4, sig("Recommended by:", people.recommendedBy, "Immediate Superior of Department Head")),
        cell(4, sig("Approved by:", people.approvedBy, "Signature over Printed Name")),
      ]),
    ],
  });

  const doc = new Document({
    creator: "OBE Assess",
    title: `CQI Form – ${item.title}`,
    sections: [
      {
        properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1080, bottom: 1080, left: 1080, right: 1080 } } },
        footers: { default: new Footer({ children: [para([run(`Revision Status / Date: ${s.documentCodes.cqiRevision ?? ""}`, { size: 8 })], { right: true })] }) },
        children: [para([run(s.documentCodes.cqiForm ?? "", { bold: true })], { right: true, after: 80 }), table],
      },
    ],
  });
  return Packer.toBuffer(doc);
}

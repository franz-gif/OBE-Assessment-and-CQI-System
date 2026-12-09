// Faculty quick guide (2 pages, Letter) for the orientation. Usage: npx tsx tools/guide/quick-guide.ts
// Writes docs/OBE-Assess-Faculty-Quick-Guide.docx. Edit the text here and re-run; don't edit the .docx by hand.
import { writeFileSync } from "node:fs";
import { AlignmentType, BorderStyle, Document, LevelFormat, Packer, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType } from "docx";

const FONT = "Arial";
const p = (text: string | TextRun[], opts: { after?: number; bold?: boolean } = {}) =>
  new Paragraph({ spacing: { after: opts.after ?? 60 }, children: typeof text === "string" ? [new TextRun({ text, bold: opts.bold })] : text });
const h = (text: string) => new Paragraph({ spacing: { before: 140, after: 60 }, children: [new TextRun({ text, bold: true, size: 24 })] });
const b = (s: string) => new TextRun({ text: s, bold: true });
const t = (s: string) => new TextRun(s);
const num = (ref: string, runs: TextRun[]) => new Paragraph({ numbering: { reference: ref, level: 0 }, spacing: { after: 40 }, children: runs });
const bullet = (runs: TextRun[]) => new Paragraph({ numbering: { reference: "bullets", level: 0 }, spacing: { after: 40 }, children: runs });

const border = { style: BorderStyle.SINGLE, size: 4, color: "BFBFBF" };
const cell = (text: string, w: number, head: boolean) =>
  new TableCell({
    width: { size: w, type: WidthType.DXA },
    borders: { top: border, bottom: border, left: border, right: border },
    shading: head ? { type: ShadingType.CLEAR, color: "auto", fill: "FACC15" } : undefined,
    margins: { top: 50, bottom: 50, left: 90, right: 90 },
    children: [new Paragraph({ children: [new TextRun({ text, bold: head })] })],
  });
const table = (widths: number[], rows: string[][]) =>
  new Table({
    width: { size: widths.reduce((a, x) => a + x, 0), type: WidthType.DXA },
    columnWidths: widths,
    rows: rows.map((r, i) => new TableRow({ tableHeader: i === 0, children: r.map((c, j) => cell(c, widths[j], i === 0)) })),
  });

const steps = ["s1", "s2", "s3", "s4"];
const doc = new Document({
  styles: { default: { document: { run: { font: FONT, size: 20 } } } },
  numbering: {
    config: [
      { reference: "bullets", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 360, hanging: 240 } } } }] },
      ...steps.map((reference) => ({ reference, levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 360, hanging: 280 } } } }] })),
    ],
  },
  sections: [
    {
      properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1000, bottom: 1000, left: 1080, right: 1080 } } },
      children: [
        new Paragraph({ spacing: { after: 40 }, children: [new TextRun({ text: "OBE Assess – Faculty Quick Guide", bold: true, size: 32 })] }),
        p([t("Student Outcome (SO) ratings, course outcome (CO) scores and CQI items for the sections you teach. Ask your Program Chair for the web address.")], { after: 120 }),

        h("1. Sign in"),
        num("s1", [t("Open OBE Assess and sign in with the e-mail and temporary password from the Admin.")]),
        num("s1", [t("You are asked to "), b("choose a new password"), t(" (at least 10 characters). Keep it to yourself; never share an account.")]),
        num("s1", [t("The "), b("Dashboard"), t(" lists your sections this term, how many cells are rated, and whether each is submitted.")]),
        p([t("Forgot your password? The Admin resets it; you choose a new one at the next sign-in.")]),

        h("2. Class list"),
        num("s2", [t("Sections → your section → "), b("Import class list"), t(": an Excel (.xlsx) or CSV file with student number and name. Check the preview, then confirm.")]),
        num("s2", [t("Or "), b("Add a student"), t(" one at a time. The file is read and not kept on the server.")]),

        h("3. Rate the performance indicators (1–6)"),
        p([t("Your section shows a "), b("Ratings"), t(" page when its course is a source of an SO assessment plan this term. Each column is a performance indicator (PI); the Indicators list above the grid names each one, and hovering a column heading shows it.")]),
        num("s3", [b("Online: "), t("type ratings in the grid and press "), b("Save ratings"), t(". Up to two decimals (e.g. 4.5). Leave a cell blank if the student was not rated.")]),
        num("s3", [b("Offline: "), b("Download rating sheet (.xlsx)"), t(", fill it in Excel, then "), b("Upload filled sheet"), t(". Check the column matching and the row-by-row problem list; nothing is saved while there is an error.")]),
        num("s3", [t("When every student is rated, press "), b("Submit ratings"), t(". Submitted ratings are locked. Use "), b("Reopen ratings"), t(" to correct them; results computed from them will change.")]),
        table(
          [2000, 8080],
          [
            ["Rating", "Meaning"],
            ["6 / 5", "Excellent / Good"],
            ["4", "Satisfactory – the threshold: 4 and above counts as attained"],
            ["3 / 2 / 1", "Unsatisfactory / Poor / Very Poor – below the threshold; may create a CQI item"],
          ],
        ),
        p([t("Use the rubric of each PI (Outcomes & PIs) so that ratings mean the same in every section.")], { after: 0 }),

        h("4. CO assessment"),
        num("s4", [t("Section → "), b("CO assessment"), t(". Add each assessment or rubric criterion, tag it to one course outcome (CO) and give its maximum points.")]),
        num("s4", [t("Enter points in the grid, or "), b("Download score sheet (.xlsx)"), t(" and upload it. Blank = not taken (left out); enter 0 for work not submitted.")]),
        num("s4", [t("Set the passing score and target % (default 70/70), write the Analysis, and download the "), b("CO Assessment Report"), t(" (.docx).")]),

        h("5. CQI items for your courses"),
        bullet([t("The SO Chair creates CQI items from the results. Open "), b("CQI"), t(" to see the items of courses you teach.")]),
        bullet([t("A generated item starts as a "), b("Demo draft – review required"), t(": read it, rewrite it in your own words, and save. It cannot be endorsed until a person has saved it.")]),
        bullet([t("When the action is done, upload the "), b("evidence"), t(" (PDF, image, DOCX or XLSX, up to 10 MB) so the item can be marked Implemented.")]),
        bullet([t("Flow: Prepared → Endorsed (Program Chair) → Recommended and Approved (Dean) → Implemented → Evaluated against next term's results.")]),

        h("6. Where to find things"),
        table(
          [2600, 7480],
          [
            ["Menu", "What you do there"],
            ["Dashboard", "Your sections, rated/submitted state, overdue CQI items of your courses"],
            ["Sections", "Class lists, Ratings, CO assessment of your sections"],
            ["Outcomes & PIs", "SO statements, performance indicators and their 1–6 rubrics"],
            ["Curriculum map", "Which SOs each course Introduces / Enhances / Demonstrates; course outcomes; syllabus links"],
            ["SO plans", "Which courses and PIs are assessed this term (read only for faculty)"],
            ["CQI", "CQI items of the courses you teach"],
          ],
        ),

        h("7. Student data privacy (RA 10173)"),
        bullet([t("Only you, your program's SO Chair and Program Chair, and the Dean can see your class list, ratings and CO scores. The Admin cannot.")]),
        bullet([t("Delete downloaded rating and score sheets from shared or lab computers after uploading them. Don't e-mail them or post them in group chats.")]),
        bullet([t("Never upload class lists or grade sheets as CQI evidence. Don't share Drive folders with student names by public link.")]),
        bullet([t("Sign out on shared computers.")]),

        h("Need help?"),
        p([t("Wrong section, missing PI, or a section that should not be rated: your "), b("Program Chair"), t(". Account and password: the "), b("Admin"), t(". An upload error message always says the row and the reason; fix the file and upload it again.")]),
      ],
    },
  ],
});

Packer.toBuffer(doc).then((buf) => writeFileSync("docs/OBE-Assess-Faculty-Quick-Guide.docx", buf));

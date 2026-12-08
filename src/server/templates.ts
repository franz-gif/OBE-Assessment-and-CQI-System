import Docxtemplater from "docxtemplater";
import PizZip from "pizzip";
import { Document, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } from "docx";
import { and, desc, eq, isNull } from "drizzle-orm";
import type { DB } from "@/db";
import { reportTemplates, TEMPLATE_TYPES, type TemplateType } from "@/db/schema";
import { fmt2, fmtX, pct, type SoResult } from "@/lib/attainment";
import { coResult } from "@/lib/co";
import { canInProgram, type Role } from "@/lib/roles";
import { buildReport, EMPTY_NARRATIVES } from "@/lib/so-report";
import { coReportData, cqiData, curriculumMapData, FIELDS, requiredTags, soReportData, TEMPLATE_LABELS, type Common, type Field } from "@/lib/template-fields";
import { so2Data } from "@/lib/__fixtures__/so-data";
import { writeAudit } from "./audit";
import { openDocx } from "./docx-read";
import { computeSo } from "./results";
import type { Settings } from "./settings";
import type { Result } from "./users";

export type ReportTemplate = typeof reportTemplates.$inferSelect;
type Actor = { id: string; roles: readonly Role[]; programIds: readonly number[] };

export const isTemplateType = (t: unknown): t is TemplateType => TEMPLATE_TYPES.includes(t as TemplateType);

/** Admin and Dean manage college-wide templates and every program's; Program Chairs their own programs'. */
export function canManageTemplates(u: Actor, programId: number | null) {
  return programId === null ? u.roles.some((r) => r === "admin" || r === "dean") : canInProgram(u, "templates.manage", programId);
}

// ---- The engine: {{tag}}, {{#loop}}...{{/loop}} (a loop in one table row repeats the row), dotted paths ----

function engine(bytes: Uint8Array, seen?: Set<string>) {
  const parser = (tag: string) => {
    seen?.add(tag);
    return { get: (scope: unknown) => (tag === "." ? scope : tag.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), scope)) };
  };
  return new Docxtemplater(new PizZip(bytes), { delimiters: { start: "{{", end: "}}" }, paragraphLoop: true, linebreaks: true, parser, nullGetter: () => "" });
}

function templateErrors(e: unknown): string {
  const list = (e as { properties?: { errors?: { properties?: { explanation?: string } }[]; explanation?: string } }).properties;
  const msgs = list?.errors?.map((x) => x.properties?.explanation).filter(Boolean) ?? (list?.explanation ? [list.explanation] : []);
  return msgs.length ? msgs.slice(0, 5).join("; ") : "The placeholders could not be read.";
}

/** The upload checks of Section 4 (signature, size, macros, zip bomb), then the placeholders it uses. */
export async function inspectTemplate(bytes: Uint8Array): Promise<Result<string[]>> {
  const z = await openDocx(bytes);
  if (!z.ok) return z;
  const seen = new Set<string>();
  try {
    engine(bytes, seen);
  } catch (e) {
    return { ok: false, error: `The template has errors: ${templateErrors(e)}.` };
  }
  return { ok: true, value: [...seen].sort() };
}

export function fillTemplate(bytes: Uint8Array, data: object): Buffer {
  const d = engine(bytes);
  d.render(data);
  return d.getZip().generate({ type: "nodebuffer", compression: "DEFLATE" }) as Buffer;
}

// ---- Versions ----

const scope = (programId: number | null) => (programId === null ? isNull(reportTemplates.programId) : eq(reportTemplates.programId, programId));

export async function listTemplates(db: DB, type: TemplateType, programId: number | null) {
  return db
    .select({ id: reportTemplates.id, version: reportTemplates.version, fileName: reportTemplates.fileName, tags: reportTemplates.tags, missing: reportTemplates.missing, active: reportTemplates.active, uploadedAt: reportTemplates.uploadedAt, programId: reportTemplates.programId })
    .from(reportTemplates)
    .where(and(eq(reportTemplates.type, type), scope(programId)))
    .orderBy(desc(reportTemplates.version));
}

export async function getTemplate(db: DB, id: number) {
  return (await db.query.reportTemplates.findFirst({ where: eq(reportTemplates.id, id) })) ?? null;
}

/** Saves a new, inactive version. Missing required placeholders are reported, not refused. */
export async function uploadTemplate(db: DB, actorId: string, type: TemplateType, programId: number | null, file: { name: string; bytes: Uint8Array }): Promise<Result<{ id: number; version: number; missing: string[] }>> {
  if (!/\.docx$/i.test(file.name)) return { ok: false, error: "Upload a Word (.docx) file. Macro-enabled .docm files are not accepted." };
  const tags = await inspectTemplate(file.bytes);
  if (!tags.ok) return tags;
  const missing = requiredTags(type).filter((t) => !tags.value.includes(t));
  const version = ((await listTemplates(db, type, programId))[0]?.version ?? 0) + 1;
  const fileName = file.name.replace(/[^\w .()-]/g, "_").slice(-120);
  const [row] = await db.insert(reportTemplates).values({ type, programId, version, fileName, data: file.bytes, tags: tags.value, missing, uploadedBy: actorId }).returning({ id: reportTemplates.id });
  await writeAudit(db, { actorId, action: "template.upload", entity: "template", entityId: String(row.id), meta: { type, programId, version, missing: missing.length } });
  return { ok: true, value: { id: row.id, version, missing } };
}

/** Makes one version the active one of its type and scope; id null = back to the built-in layout. */
export async function activateTemplate(db: DB, actorId: string, type: TemplateType, programId: number | null, id: number | null): Promise<Result> {
  if (id !== null) {
    const t = await getTemplate(db, id);
    if (!t || t.type !== type || t.programId !== programId) return { ok: false, error: "Template not found." };
  }
  await db.transaction(async (tx) => {
    await tx.update(reportTemplates).set({ active: false }).where(and(eq(reportTemplates.type, type), scope(programId)));
    if (id !== null) await tx.update(reportTemplates).set({ active: true }).where(eq(reportTemplates.id, id));
  });
  await writeAudit(db, { actorId, action: id === null ? "template.builtin" : "template.activate", entity: "template", entityId: String(id ?? type), meta: { type, programId } });
  return { ok: true, value: undefined };
}

/** The program's active template, else the college-wide one, else null (built-in). */
export async function activeTemplate(db: DB, type: TemplateType, programId: number) {
  const rows = await db.select().from(reportTemplates).where(and(eq(reportTemplates.type, type), eq(reportTemplates.active, true)));
  return rows.find((r) => r.programId === programId) ?? rows.find((r) => r.programId === null) ?? null;
}

/**
 * Generates a report with the active (or the pinned) uploaded template, else the built-in layout. A template that
 * fails to render falls back to the built-in layout, so a report can always be downloaded; templateError says so.
 * pinned: undefined = whatever is active now; null = built-in; a number = that version (approved SO reports).
 */
export async function renderReport(
  db: DB,
  type: TemplateType,
  programId: number,
  data: () => object,
  builtin: () => Promise<Buffer>,
  pinned?: number | null,
): Promise<{ buf: Buffer; templateId: number | null; templateError?: string }> {
  const t = pinned === undefined ? await activeTemplate(db, type, programId) : pinned === null ? null : await getTemplate(db, pinned);
  if (!t) return { buf: await builtin(), templateId: null };
  try {
    return { buf: fillTemplate(t.data, data()), templateId: t.id };
  } catch (e) {
    return { buf: await builtin(), templateId: null, templateError: templateErrors(e) };
  }
}

/** The fields every template type has, from the settings, program and term of the report. */
export const commonOf = (s: Settings, p: { code: string; name: string; department: string }, term: string, docCode = ""): Common => ({
  institutionName: s.institutionName,
  campus: s.campus,
  college: s.college,
  department: p.department,
  programCode: p.code,
  programName: p.name,
  term,
  docCode,
});

// ---- Sample data (anonymized fixtures) and sample templates ----

export const soFigures = (r: SoResult) => ({
  doa: pct(r.doa),
  verdict: r.doa ? (r.attained ? "ATTAINED" : "NOT ATTAINED") : "",
  target: fmtX(r.target),
  combinedMean: fmt2(r.combinedMean),
  combinedMeanPct: pct(r.combinedMeanPct),
});

const SAMPLE_COMMON: Common = {
  institutionName: "Sample Institute",
  campus: "Main",
  college: "College of Computer Studies",
  department: "Information Technology",
  programCode: "BSIT",
  programName: "Bachelor of Science in Information Technology",
  term: "2nd Semester, SY 2025-2026",
  docCode: "DOC-000",
};

export function sampleData(type: TemplateType): object {
  if (type === "so_report") {
    const d = so2Data();
    const r = computeSo(d);
    const n = { ...EMPTY_NARRATIVES, analysis: ["Sample analysis bullet."], cqiActions: ["Sample CQI action."] };
    return soReportData(SAMPLE_COMMON, buildReport(d, r), n, { draft: true, figures: soFigures(r) });
  }
  if (type === "cqi_form")
    return cqiData(
      SAMPLE_COMMON,
      {
        title: "SO 2: CBS 404A PI No. 2",
        sources: ["student_outcome"],
        othersSpecify: "",
        currentState: "In the 2nd Semester, SY 2025-2026, 57 of 62 students (91.94%) obtained a satisfactory rating or higher in PI No. 2.",
        particulars: "Guided exercises with formative feedback before the summative output.",
        neededResources: "Laboratory time",
        targetDate: "1st Semester, SY 2026-2027",
        responsible: "Course faculty",
        expectedOutcome: "Fewer students at or below the threshold.",
        recommendedAction: "approval",
        status: "approved",
        preparedAt: new Date(2026, 4, 1),
        endorsedAt: new Date(2026, 4, 2),
        approvedAt: new Date(2026, 4, 3),
      },
      { preparedBy: "Sample Faculty", endorsedBy: "Sample Program Chair", recommendedBy: "Sample Dean", approvedBy: "Sample Dean" },
      "1 / 2023 Jan 23",
    );
  if (type === "curriculum_map")
    return curriculumMapData(
      SAMPLE_COMMON,
      {
        sos: [1, 2, 3].map((number) => ({ number, statement: `Sample statement of SO ${number}` })),
        courses: [
          { yearGroup: "1st Year, 1st Sem", code: "CCS 101", title: "Introduction to Computing", levels: { 1: "I", 2: "I" }, syllabusUrl: "https://example.edu/syllabus", wlapUrl: null, labManualUrl: null },
          { yearGroup: "4th Year, 1st Sem", code: "CIT 403", title: "System Integration and Architecture 2", levels: { 1: "D", 3: "E" }, syllabusUrl: null, wlapUrl: null, labManualUrl: null },
        ],
      },
      [],
    );
  const result = coResult({
    cos: [
      { id: 1, code: "CO1", statement: "Design an integrated system" },
      { id: 2, code: "CO2", statement: "Evaluate system architectures" },
    ],
    assessments: [
      { id: 1, coId: 1, name: "Project", maxPoints: 50 },
      { id: 2, coId: 2, name: "Quiz 1", maxPoints: 20 },
    ],
    students: [1, 2, 3].map((i) => ({ id: i, name: `Student 00${i}` })),
    scores: new Map([["1:1", 45], ["2:1", 30], ["3:1", 38], ["1:2", 18], ["2:2", 12], ["3:2", 15]]),
    passing: 70,
    target: 70,
  });
  return coReportData(SAMPLE_COMMON, { course: { code: "CIT 403", title: "System Integration and Architecture 2" }, section: "Section 1", faculty: "Sample Faculty", passing: 70, target: 70, result, analysis: "Sample analysis.", actions: "Sample action." }, { proposed: false });
}

/** A starting template with every placeholder, to edit in Word. */
export async function sampleTemplate(type: TemplateType): Promise<Buffer> {
  const run = (text: string, o: { bold?: boolean; size?: number } = {}) => new TextRun({ text, font: "Arial", size: (o.size ?? 10) * 2, bold: o.bold });
  const p = (...runs: TextRun[]) => new Paragraph({ children: runs, spacing: { after: 60 } });
  const inline = (f: Field): string => (f.loop ? `{{#${f.tag}}}${f.loop.map(inline).join(" ")}{{/${f.tag}}}` : `{{${f.tag}}}`);
  const cell = (text: string, bold = false) => new TableCell({ children: [p(run(text, { bold }))] });
  const out: (Paragraph | Table)[] = [
    p(run(`${TEMPLATE_LABELS[type]} – sample template`, { bold: true, size: 14 })),
    p(run("Each line shows a placeholder. Keep the ones you need, move them into your own layout, and delete the rest. Loops: {{#name}} ... {{/name}} repeat their content; in a table, put both loop tags in one row to repeat the row.", { size: 9 })),
  ];
  const walk = (fields: Field[], depth: number) => {
    for (const f of fields) {
      const pad = "    ".repeat(depth);
      if (f.table && f.loop) {
        out.push(p(run(`${pad}${f.desc}:`, { bold: true })));
        const cols = f.loop;
        out.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({ tableHeader: true, children: cols.map((c) => cell(c.desc, true)) }),
              new TableRow({ children: cols.map((c, i) => cell(`${i === 0 ? `{{#${f.tag}}}` : ""}${inline(c)}${i === cols.length - 1 ? `{{/${f.tag}}}` : ""}`)) }),
            ],
          }),
        );
      } else if (f.loop) {
        out.push(p(run(`${pad}{{#${f.tag}}}`, { bold: true })));
        walk(f.loop, depth + 1);
        out.push(p(run(`${pad}{{/${f.tag}}}`, { bold: true })));
      } else out.push(p(run(`${pad}${f.desc}: `), run(`{{${f.tag}}}`, { bold: true })));
    }
  };
  walk(FIELDS[type], 0);
  const doc = new Document({ sections: [{ properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1080, bottom: 1080, left: 1080, right: 1080 } } }, children: out }] });
  return Packer.toBuffer(doc);
}

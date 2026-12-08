import ExcelJS from "exceljs";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "@/db";
import { coAssessments, courseOutcomes, coScores, sections } from "@/db/schema";
import { coResult, coSummary } from "@/lib/co";
import { writeAudit } from "./audit";
import { readTable, studentNoColumn } from "./roster-import";
import { getRoster } from "./sections";
import type { Result } from "./users";

const fail = (e: z.ZodError) => ({ ok: false as const, error: e.issues[0]?.message ?? "Invalid input." });

// ---- Course outcomes (per course, no student data) ----

export async function listCos(db: DB, courseId: number) {
  const rows = await db.select().from(courseOutcomes).where(eq(courseOutcomes.courseId, courseId));
  // CO1, CO2, ..., CO10 in natural order
  return rows.sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
}

export const coInput = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9.\-]{0,9}$/, "Code: up to 10 letters or digits, e.g. CO1."),
  statement: z.string().trim().min(5, "Enter the outcome statement.").max(1000),
});

export async function saveCo(db: DB, actorId: string, courseId: number, id: number | null, raw: unknown): Promise<Result> {
  const p = coInput.safeParse(raw);
  if (!p.success) return fail(p.error);
  const dup = (await listCos(db, courseId)).find((c) => c.code === p.data.code && c.id !== id);
  if (dup) return { ok: false, error: `${p.data.code} already exists for this course.` };
  if (id === null) await db.insert(courseOutcomes).values({ courseId, ...p.data });
  else await db.update(courseOutcomes).set(p.data).where(and(eq(courseOutcomes.id, id), eq(courseOutcomes.courseId, courseId)));
  await writeAudit(db, { actorId, action: id === null ? "co.create" : "co.update", entity: "course", entityId: String(courseId) });
  return { ok: true, value: undefined };
}

export async function deleteCo(db: DB, actorId: string, courseId: number, id: number): Promise<Result> {
  const used = await db.query.coAssessments.findFirst({ where: eq(coAssessments.coId, id) });
  if (used) return { ok: false, error: "Assessments in a section are tagged to this CO. Remove them first." };
  await db.delete(courseOutcomes).where(and(eq(courseOutcomes.id, id), eq(courseOutcomes.courseId, courseId)));
  await writeAudit(db, { actorId, action: "co.delete", entity: "course", entityId: String(courseId) });
  return { ok: true, value: undefined };
}

// ---- Assessments and thresholds (per section) ----

export async function listAssessments(db: DB, sectionId: number) {
  return db.select().from(coAssessments).where(eq(coAssessments.sectionId, sectionId)).orderBy(asc(coAssessments.id));
}

export const assessmentInput = z.object({
  name: z.string().trim().min(1, "Name the assessment, e.g. Quiz 1.").max(80),
  coId: z.coerce.number().int().positive("Choose a CO."),
  maxPoints: z.coerce.number().positive("Max points must be more than 0.").max(10000),
});

export async function addAssessment(db: DB, actorId: string, section: { id: number; courseId: number }, raw: unknown): Promise<Result> {
  const p = assessmentInput.safeParse(raw);
  if (!p.success) return fail(p.error);
  if (!(await listCos(db, section.courseId)).some((c) => c.id === p.data.coId)) return { ok: false, error: "Choose a CO of this course." };
  if ((await listAssessments(db, section.id)).some((a) => a.name.toLowerCase() === p.data.name.toLowerCase()))
    return { ok: false, error: "An assessment with that name already exists." };
  await db.insert(coAssessments).values({ sectionId: section.id, ...p.data });
  await writeAudit(db, { actorId, action: "co.assessment.create", entity: "section", entityId: String(section.id) });
  return { ok: true, value: undefined };
}

export async function deleteAssessment(db: DB, actorId: string, sectionId: number, id: number): Promise<Result> {
  await db.delete(coAssessments).where(and(eq(coAssessments.id, id), eq(coAssessments.sectionId, sectionId)));
  await writeAudit(db, { actorId, action: "co.assessment.delete", entity: "section", entityId: String(sectionId) });
  return { ok: true, value: undefined };
}

export const coSettingsInput = z.object({
  coPassing: z.coerce.number().int().min(1, "Passing % must be 1-100.").max(100, "Passing % must be 1-100."),
  coTarget: z.coerce.number().int().min(1, "Target % must be 1-100.").max(100, "Target % must be 1-100."),
  coAnalysis: z.string().trim().max(4000),
  coActions: z.string().trim().max(4000),
});

export async function saveCoSettings(db: DB, actorId: string, sectionId: number, raw: unknown): Promise<Result> {
  const p = coSettingsInput.safeParse(raw);
  if (!p.success) return fail(p.error);
  await db.update(sections).set(p.data).where(eq(sections.id, sectionId));
  await writeAudit(db, { actorId, action: "co.settings", entity: "section", entityId: String(sectionId) });
  return { ok: true, value: undefined };
}

// ---- Scores ----

export async function getScores(db: DB, sectionId: number) {
  return db.select({ studentId: coScores.studentId, assessmentId: coScores.assessmentId, points: coScores.points }).from(coScores).where(eq(coScores.sectionId, sectionId));
}

/** "" = not scored; else 0..max with at most 2 decimals. */
export function parsePoints(raw: string, max: number): { value: number | null } | { error: string } {
  const t = raw.trim().replace(",", ".");
  if (!t) return { value: null };
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return { error: `"${raw}" is not a score (use a number with at most 2 decimals).` };
  const v = Number(t);
  if (v > max) return { error: `${v} is more than the maximum of ${max} points.` };
  return { value: v };
}

/** Every cell is checked (student in the class list, assessment of this section, 0..max); nothing is saved if one is wrong. */
export async function saveScores(db: DB, actorId: string, sectionId: number, cells: { studentId: number; assessmentId: number; raw: string }[], blankClears = true): Promise<Result<{ changed: number }>> {
  const roster = new Set((await getRoster(db, sectionId)).map((s) => s.id));
  const max = new Map((await listAssessments(db, sectionId)).map((a) => [a.id, a.maxPoints]));
  const parsed: { studentId: number; assessmentId: number; value: number | null }[] = [];
  for (const c of cells) {
    if (!roster.has(c.studentId) || !max.has(c.assessmentId)) return { ok: false, error: "A score does not belong to this section's class list or assessments." };
    const r = parsePoints(String(c.raw ?? ""), max.get(c.assessmentId)!);
    if ("error" in r) return { ok: false, error: r.error };
    if (r.value === null && !blankClears) continue;
    parsed.push({ studentId: c.studentId, assessmentId: c.assessmentId, value: r.value });
  }
  const key = (s: number, a: number) => `${s}:${a}`;
  const now = new Map((await getScores(db, sectionId)).map((r) => [key(r.studentId, r.assessmentId), r.points]));
  const changes = parsed.filter((c) => (now.get(key(c.studentId, c.assessmentId)) ?? null) !== c.value);
  if (!changes.length) return { ok: true, value: { changed: 0 } };
  await db.transaction(async (tx) => {
    for (const c of changes) {
      const where = and(eq(coScores.assessmentId, c.assessmentId), eq(coScores.studentId, c.studentId));
      if (c.value === null) await tx.delete(coScores).where(where);
      else
        await tx
          .insert(coScores)
          .values({ sectionId, studentId: c.studentId, assessmentId: c.assessmentId, points: c.value })
          .onConflictDoUpdate({ target: [coScores.assessmentId, coScores.studentId], set: { points: c.value } });
    }
  });
  // Counts only: the audit log is readable by the Admin.
  await writeAudit(db, { actorId, action: "co.scores.update", entity: "section", entityId: String(sectionId), meta: { changed: changes.length } });
  return { ok: true, value: { changed: changes.length } };
}

// ---- Offline score sheet ----

const norm = (s: string) => s.toLowerCase().replace(/\(max[^)]*\)/, "").replace(/[^a-z0-9]/g, "");
const sheetHead = (a: { name: string; maxPoints: number }) => `${a.name} (max ${a.maxPoints})`;

export async function buildScoreSheet(title: string, sectionId: number, db: DB): Promise<Buffer> {
  const [roster, list, scores] = await Promise.all([getRoster(db, sectionId), listAssessments(db, sectionId), getScores(db, sectionId)]);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Scores");
  ws.addRow([title]).font = { bold: true };
  ws.addRow(["Points earned. Leave a cell blank if the student was not scored; enter 0 for work not submitted. Do not change the Student No. column."]);
  ws.addRow([]);
  ws.addRow(["No.", "Student No.", "Name", ...list.map(sheetHead)]).font = { bold: true };
  const val = new Map(scores.map((r) => [`${r.studentId}:${r.assessmentId}`, r.points]));
  roster.forEach((s, i) => ws.addRow([i + 1, s.studentNo, s.name, ...list.map((a) => val.get(`${s.id}:${a.id}`) ?? null)]));
  ws.columns = [{ width: 5 }, { width: 16 }, { width: 34 }, ...list.map(() => ({ width: 16 }))];
  ws.views = [{ state: "frozen", xSplit: 3, ySplit: 4 }];
  list.forEach((a, k) => {
    for (let r = 5; r < 5 + roster.length; r++)
      ws.getCell(r, 4 + k).dataValidation = { type: "decimal", operator: "between", formulae: [0, a.maxPoints], allowBlank: true, showErrorMessage: true, error: `Enter 0 to ${a.maxPoints}.` };
  });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/**
 * Imports a filled score sheet (or any sheet with a Student No. column and one column per assessment name).
 * Blank cells leave scores unchanged. All or nothing: any unknown student or bad score stops the import.
 */
export async function importScores(db: DB, actorId: string, sectionId: number, file: { name: string; bytes: Uint8Array }): Promise<Result<{ changed: number; columns: number }>> {
  const t = await readTable(file.bytes, file.name);
  if (!t.ok) return t;
  const rows = t.value;
  const h = rows.slice(0, 15).findIndex((r) => studentNoColumn(r.map(String)) >= 0);
  if (h < 0) return { ok: false, error: "No Student No. column was found in the first rows." };
  const head = rows[h].map((x) => String(x ?? ""));
  const noCol = studentNoColumn(head);
  const list = await listAssessments(db, sectionId);
  const cols = list.map((a) => ({ a, col: head.findIndex((x) => norm(x) === norm(a.name)) })).filter((x) => x.col >= 0);
  if (!cols.length) return { ok: false, error: `No column matches an assessment name (${list.map((a) => a.name).join(", ") || "add assessments first"}).` };
  const byNo = new Map((await getRoster(db, sectionId)).map((s) => [s.studentNo.trim().toLowerCase(), s.id]));
  const cells: { studentId: number; assessmentId: number; raw: string }[] = [];
  const errors: string[] = [];
  for (const [i, r] of rows.slice(h + 1).entries()) {
    const no = String(r[noCol] ?? "").trim();
    if (!no) continue;
    const id = byNo.get(no.toLowerCase());
    if (id === undefined) {
      errors.push(`Row ${h + i + 2}: student ${no} is not in the class list.`);
      continue;
    }
    for (const { a, col } of cols) {
      const raw = String(r[col] ?? "");
      const p = parsePoints(raw, a.maxPoints);
      if ("error" in p) errors.push(`Row ${h + i + 2}, ${a.name}: ${p.error}`);
      else cells.push({ studentId: id, assessmentId: a.id, raw });
    }
  }
  if (errors.length) return { ok: false, error: `Nothing was imported. ${errors.slice(0, 5).join(" ")}${errors.length > 5 ? ` (${errors.length - 5} more)` : ""}` };
  const s = await saveScores(db, actorId, sectionId, cells, false);
  return s.ok ? { ok: true, value: { changed: s.value.changed, columns: cols.length } } : s;
}

// ---- Results ----

export async function coView(db: DB, section: { id: number; courseId: number; coPassing: number; coTarget: number }) {
  const [cos, assessments, roster, scores] = await Promise.all([listCos(db, section.courseId), listAssessments(db, section.id), getRoster(db, section.id), getScores(db, section.id)]);
  const r = coResult({
    cos,
    assessments,
    students: roster,
    scores: new Map(scores.map((s) => [`${s.studentId}:${s.assessmentId}`, s.points])),
    passing: section.coPassing,
    target: section.coTarget,
  });
  return { cos, assessments, roster, scores, result: r, summary: coSummary(r, section.coPassing, section.coTarget) };
}
export type CoView = Awaited<ReturnType<typeof coView>>;


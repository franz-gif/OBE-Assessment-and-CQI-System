import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "@/db";
import { soReportComments, soReports, users } from "@/db/schema";
import { demoProvider, draftNarratives, narrativeInput, type DraftProvider } from "@/lib/narratives";
import { buildReport, EMPTY_NARRATIVES, type Narratives } from "@/lib/so-report";
import type { Role } from "@/lib/roles";
import { writeAudit } from "./audit";
import { planCqiActions } from "./cqi";
import { computeSo, getSnapshot, hashSoData, loadSoData, saveSnapshot } from "./results";
import { activeTemplate } from "./templates";
import type { Result } from "./users";

export type ReportStatus = "draft" | "reviewed" | "approved";
type Actor = { id: string; roles: readonly Role[]; programIds: readonly number[] };

/**
 * Draft -> Reviewed (Program Chair or Dean) -> Approved (Dean). A reviewer can return a Reviewed report to Draft;
 * the Dean can reopen an Approved one. Narratives are edited only while Draft.
 */
export function nextSteps(u: Actor, programId: number, status: ReportStatus): { to: ReportStatus; label: string }[] {
  const dean = u.roles.includes("dean");
  const chair = dean || (u.roles.includes("program_chair") && u.programIds.includes(programId));
  if (status === "draft") return chair ? [{ to: "reviewed", label: "Mark as reviewed" }] : [];
  if (status === "reviewed") return [...(dean ? [{ to: "approved" as const, label: "Approve" }] : []), ...(chair ? [{ to: "draft" as const, label: "Return for revision" }] : [])];
  return dean ? [{ to: "draft", label: "Reopen" }] : [];
}

export async function getReportRow(db: DB, planId: number) {
  return (await db.query.soReports.findFirst({ where: eq(soReports.planId, planId) })) ?? null;
}

async function ensureRow(db: DB, planId: number) {
  return (await getReportRow(db, planId)) ?? (await db.insert(soReports).values({ planId }).returning())[0];
}

/** Everything a page or export needs. Approved reports come from their snapshot; others from the live data. */
export async function reportView(db: DB, programId: number, planId: number) {
  const live = await loadSoData(db, programId, planId);
  if (!live) return null;
  const row = await getReportRow(db, planId);
  const snap = row?.status === "approved" && row.snapshotId ? await getSnapshot(db, planId, row.snapshotId) : null;
  const data = snap ? snap.data : live;
  const result = computeSo(data);
  const report = buildReport(data, result);
  const narratives = { ...EMPTY_NARRATIVES, ...((row?.narratives as Partial<Narratives>) ?? {}) };
  // CQI items of this SO (Step 7) follow the written CQI actions; an approved report keeps those it was approved with.
  const cqiItemActions = snap ? (row?.approvedCqiActions ?? []) : await planCqiActions(db, planId);
  return {
    data,
    result,
    report,
    narratives,
    cqiItemActions,
    /** What the DOCX and the print view print. */
    exportNarratives: { ...narratives, cqiActions: [...narratives.cqiActions, ...cqiItemActions] },
    status: (row?.status ?? "draft") as ReportStatus,
    draftedBy: row?.draftedBy ?? "",
    row,
    // An approved report whose data changed afterwards: the report itself never changes.
    outOfDate: !!snap && snap.hash !== hashSoData(live),
  };
}

/** Fills the narratives with a draft (demo mode unless an AI provider is given). Only for Draft reports. */
export async function draftReport(db: DB, actorId: string, programId: number, planId: number, provider: DraftProvider = demoProvider, by = "demo"): Promise<Result> {
  const v = await reportView(db, programId, planId);
  if (!v) return { ok: false, error: "Plan not found." };
  if (v.status !== "draft") return { ok: false, error: "Only a draft report can be redrafted." };
  if (!v.result.doa) return { ok: false, error: "There are no ratings to write about yet." };
  const d = await draftNarratives(provider, narrativeInput(v.data, v.result, v.report));
  if (!d.ok) return d;
  const row = await ensureRow(db, planId);
  await db.update(soReports).set({ narratives: d.value, draftedBy: by, updatedAt: new Date(), updatedBy: actorId }).where(eq(soReports.id, row.id));
  await writeAudit(db, { actorId, action: "report.draft", entity: "so_report", entityId: String(row.id), meta: { by } });
  return { ok: true, value: undefined };
}

const lines = (s: string) => s.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
export const narrativesInput = z.object({
  conclusions: z.record(z.string(), z.string().trim().max(3000)),
  analysis: z.string().max(10000).transform(lines),
  cqiActions: z.string().max(10000).transform(lines),
});

/** A person saved the text: it is no longer an unreviewed draft. */
export async function saveNarratives(db: DB, actorId: string, planId: number, raw: unknown): Promise<Result> {
  const p = narrativesInput.safeParse(raw);
  if (!p.success) return { ok: false, error: "The text is too long." };
  const row = await ensureRow(db, planId);
  if (row.status !== "draft") return { ok: false, error: "The report is not a draft. Return it for revision to change the text." };
  const conclusions = Object.fromEntries(Object.entries(p.data.conclusions).filter(([, t]) => t));
  await db.update(soReports).set({ narratives: { ...p.data, conclusions }, draftedBy: "", updatedAt: new Date(), updatedBy: actorId }).where(eq(soReports.id, row.id));
  await writeAudit(db, { actorId, action: "report.update", entity: "so_report", entityId: String(row.id) });
  return { ok: true, value: undefined };
}

export async function setReportStatus(db: DB, actor: Actor, programId: number, planId: number, to: ReportStatus): Promise<Result> {
  const row = await ensureRow(db, planId);
  if (!nextSteps(actor, programId, row.status).some((s) => s.to === to)) return { ok: false, error: "You cannot do that with this report." };
  if (to === "reviewed" && row.draftedBy) return { ok: false, error: "The text is still an unedited draft. Read it, edit it if needed, and save it first." };
  const now = new Date();
  const set: Partial<typeof soReports.$inferInsert> = { status: to, updatedAt: now, updatedBy: actor.id };
  if (to === "reviewed") Object.assign(set, { reviewedBy: actor.id, reviewedAt: now });
  if (to === "approved") {
    const snapshotId = await saveSnapshot(db, actor.id, programId, planId);
    if (!snapshotId) return { ok: false, error: "Plan not found." };
    Object.assign(set, { approvedBy: actor.id, approvedAt: now, snapshotId, approvedCqiActions: await planCqiActions(db, planId), approvedTemplateId: (await activeTemplate(db, "so_report", programId))?.id ?? null });
  }
  if (to === "draft") Object.assign(set, { reviewedBy: null, reviewedAt: null, approvedBy: null, approvedAt: null, snapshotId: null, approvedCqiActions: null, approvedTemplateId: null });
  await db.update(soReports).set(set).where(eq(soReports.id, row.id));
  await writeAudit(db, { actorId: actor.id, action: `report.${to === "draft" ? (row.status === "approved" ? "reopen" : "return") : to}`, entity: "so_report", entityId: String(row.id) });
  return { ok: true, value: undefined };
}

export async function addComment(db: DB, actorId: string, planId: number, body: string): Promise<Result> {
  const text = body.trim();
  if (!text) return { ok: false, error: "Write a comment first." };
  if (text.length > 4000) return { ok: false, error: "The comment is too long." };
  const row = await ensureRow(db, planId);
  await db.insert(soReportComments).values({ reportId: row.id, userId: actorId, body: text });
  // The comment text stays out of the audit log (the Admin reads it).
  await writeAudit(db, { actorId, action: "report.comment", entity: "so_report", entityId: String(row.id) });
  return { ok: true, value: undefined };
}

export async function listComments(db: DB, planId: number) {
  const row = await getReportRow(db, planId);
  if (!row) return [];
  return db
    .select({ id: soReportComments.id, body: soReportComments.body, createdAt: soReportComments.createdAt, by: users.name })
    .from(soReportComments)
    .leftJoin(users, eq(users.id, soReportComments.userId))
    .where(eq(soReportComments.reportId, row.id))
    .orderBy(asc(soReportComments.id));
}

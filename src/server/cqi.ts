import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "@/db";
import { CQI_SOURCES, cqiEvidence, cqiItems, sections, soPlans, terms, users, type CqiSource } from "@/db/schema";
import { cqiCandidates, cqiFieldsSchema, cqiUnknownNumbers, demoCqiFields, loopProposal, type LoopProposal } from "@/lib/cqi";
import { canSeeProgramResults, type Role } from "@/lib/roles";
import { writeAudit } from "./audit";
import { openOoxml } from "./docx-read";
import { planOverview } from "./plans";
import { computeSo, loadSoData } from "./results";
import { getSettings } from "./settings";
import { listTerms, termLabel } from "./terms";
import type { Result } from "./users";

export type CqiItem = typeof cqiItems.$inferSelect;
export type CqiStatus = CqiItem["status"];
export type CqiAction = NonNullable<CqiItem["recommendedAction"]>;
type Actor = { id: string; roles: readonly Role[]; programIds: readonly number[] };

export const CQI_SOURCE_LABELS: Record<CqiSource, string> = {
  student_outcome: "Student Outcome",
  competition: "Competition/Contest",
  accreditation: "Accreditation/Certification",
  advisory_board: "Advisory Board",
  benchmarking: "Benchmarking Visit",
  linkage: "Linkage",
  others: "Others (specify)",
};
export const CQI_ACTION_LABELS: Record<CqiAction, string> = { approval: "For Approval", disapproval: "For Disapproval", revision: "For Revision", deferment: "For Deferment" };
export const CQI_STATUS_LABELS: Record<CqiStatus, string> = {
  prepared: "Prepared",
  endorsed: "Endorsed",
  recommended: "Recommended",
  approved: "Approved",
  implemented: "Implemented",
  evaluated: "Evaluated",
};

/** The term after a term, as a label for "Implementation Target Date" ("2nd Semester, SY 2025-2026" -> "1st Semester, SY 2026-2027"). */
export function nextTermLabel(t: { semester: string; schoolYear: string }) {
  const [a, b] = t.schoolYear.split("-").map(Number);
  if (t.semester === "1st Semester") return `2nd Semester, SY ${t.schoolYear}`;
  return Number.isFinite(a) && Number.isFinite(b) ? `1st Semester, SY ${a + 1}-${b + 1}` : "";
}

/** Courses the user teaches in a term: faculty see and edit the CQI items of those courses. */
export async function taughtCourses(db: DB, userId: string, termId: number) {
  const rows = await db.select({ courseId: sections.courseId }).from(sections).where(and(eq(sections.termId, termId), eq(sections.facultyId, userId)));
  return new Set(rows.map((r) => r.courseId));
}

/** Who may open an item: the program's SO Chair, Program Chair and the Dean; and the faculty of its course. */
export async function cqiAccess(db: DB, u: Actor, item: Pick<CqiItem, "programId" | "termId" | "courseId">) {
  if (canSeeProgramResults(u, item.programId)) return "manage" as const;
  if (item.courseId !== null && (await taughtCourses(db, u.id, item.termId)).has(item.courseId)) return "faculty" as const;
  return null;
}

/**
 * Prepared -> Endorsed (Program Chair or Dean) -> Recommended with an action (Dean; "For Revision" sends it back to
 * Prepared) -> Approved (Dean, when recommended for approval) -> Implemented (anyone who can edit, with evidence)
 * -> Evaluated (Program Chair or Dean, with "closing the loop").
 */
export function cqiSteps(u: Actor, item: Pick<CqiItem, "programId" | "status" | "recommendedAction">, access: "manage" | "faculty" | null) {
  const dean = u.roles.includes("dean");
  const chair = dean || (u.roles.includes("program_chair") && u.programIds.includes(item.programId));
  const out: { to: CqiStatus; label: string; action?: CqiAction }[] = [];
  if (item.status === "prepared" && chair) out.push({ to: "endorsed", label: "Endorse" });
  if ((item.status === "endorsed" || (item.status === "recommended" && item.recommendedAction !== "approval")) && dean)
    for (const a of ["approval", "revision", "deferment", "disapproval"] as const) out.push({ to: "recommended", label: `Recommend: ${CQI_ACTION_LABELS[a]}`, action: a });
  if (item.status === "recommended" && item.recommendedAction === "approval" && dean) out.push({ to: "approved", label: "Approve" });
  if (item.status === "approved" && access) out.push({ to: "implemented", label: "Mark as implemented" });
  return out;
}

export async function listCqi(db: DB, programId: number, termId: number) {
  return db.select().from(cqiItems).where(and(eq(cqiItems.programId, programId), eq(cqiItems.termId, termId))).orderBy(asc(cqiItems.id));
}

export async function getCqi(db: DB, id: number) {
  return (await db.query.cqiItems.findFirst({ where: eq(cqiItems.id, id) })) ?? null;
}

async function termOf(db: DB, termId: number) {
  return (await db.query.terms.findFirst({ where: eq(terms.id, termId) }))!;
}

/** Creates the CQI items the term's SO results call for, each with a demo draft. Existing ones are left alone. */
export async function generateCqi(db: DB, actorId: string, programId: number, termId: number) {
  const rules = (await getSettings(db)).cqiRules;
  const next = nextTermLabel(await termOf(db, termId));
  let created = 0;
  let found = 0;
  for (const { plan } of await planOverview(db, programId, termId)) {
    if (!plan) continue;
    const d = await loadSoData(db, programId, plan.id);
    if (!d?.sources.length) continue;
    for (const c of cqiCandidates(plan.id, d, computeSo(d), rules)) {
      found++;
      const rows = await db
        .insert(cqiItems)
        .values({ programId, termId, planId: plan.id, courseId: c.courseId, ruleKey: c.ruleKey, title: c.title, baseline: c.baseline, sources: ["student_outcome"], ...demoCqiFields(c.baseline, next), draftedBy: "demo", preparedBy: actorId })
        .onConflictDoNothing({ target: cqiItems.ruleKey })
        .returning({ id: cqiItems.id });
      created += rows.length;
    }
  }
  await writeAudit(db, { actorId, action: "cqi.generate", entity: "program", entityId: String(programId), meta: { termId, created, existing: found - created } });
  return { created, existing: found - created };
}

const sourcesInput = z.array(z.enum(CQI_SOURCES)).min(1, "Check at least one source of improvement.");
export const manualInput = cqiFieldsSchema.extend({
  title: z.string().trim().min(3, "Give the item a short title.").max(200),
  sources: sourcesInput,
  othersSpecify: z.string().trim().max(200),
});

export async function createManualCqi(db: DB, actorId: string, programId: number, termId: number, raw: unknown): Promise<Result<{ id: number }>> {
  const p = manualInput.safeParse(raw);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Invalid input." };
  if (p.data.sources.includes("others") && !p.data.othersSpecify) return { ok: false, error: "Specify the other source." };
  const [row] = await db.insert(cqiItems).values({ programId, termId, ...p.data, preparedBy: actorId }).returning({ id: cqiItems.id });
  await writeAudit(db, { actorId, action: "cqi.create", entity: "cqi_item", entityId: String(row.id) });
  return { ok: true, value: row };
}

export const editInput = cqiFieldsSchema.extend({ sources: sourcesInput, othersSpecify: z.string().trim().max(200) });

/** A person saved the fields: they are no longer an unreviewed draft. Only while Prepared. */
export async function saveCqiFields(db: DB, actorId: string, id: number, raw: unknown): Promise<Result> {
  const p = editInput.safeParse(raw);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Invalid input." };
  const item = await getCqi(db, id);
  if (!item) return { ok: false, error: "Not found." };
  if (item.status !== "prepared") return { ok: false, error: "Only a Prepared form can be edited. The Dean can recommend it For Revision." };
  await db.update(cqiItems).set({ ...p.data, draftedBy: "", updatedAt: new Date() }).where(eq(cqiItems.id, id));
  await writeAudit(db, { actorId, action: "cqi.update", entity: "cqi_item", entityId: String(id) });
  return { ok: true, value: undefined };
}

/** Redrafts the fields (demo mode) from the item's baseline; refused if the draft has numbers that were not computed. */
export async function draftCqi(db: DB, actorId: string, id: number): Promise<Result> {
  const item = await getCqi(db, id);
  if (!item?.baseline) return { ok: false, error: "Only items created from SO results can be drafted." };
  if (item.status !== "prepared") return { ok: false, error: "Only a Prepared form can be redrafted." };
  const next = nextTermLabel(await termOf(db, item.termId));
  const f = demoCqiFields(item.baseline, next);
  const bad = cqiUnknownNumbers(f, item.baseline, next);
  if (bad.length) return { ok: false, error: `The draft used numbers that were not computed (${bad.join(", ")}); nothing was saved.` };
  await db.update(cqiItems).set({ ...f, draftedBy: "demo", updatedAt: new Date() }).where(eq(cqiItems.id, id));
  await writeAudit(db, { actorId, action: "cqi.draft", entity: "cqi_item", entityId: String(id), meta: { by: "demo" } });
  return { ok: true, value: undefined };
}

export async function setCqiStatus(db: DB, actor: Actor, id: number, to: CqiStatus, action?: CqiAction): Promise<Result> {
  const item = await getCqi(db, id);
  if (!item) return { ok: false, error: "Not found." };
  const access = await cqiAccess(db, actor, item);
  if (!cqiSteps(actor, item, access).some((s) => s.to === to && s.action === action)) return { ok: false, error: "You cannot do that with this form." };
  if (to === "endorsed" && (item.draftedBy || !item.particulars)) return { ok: false, error: "Fill in the form and save it before endorsing it (drafts must be read and saved first)." };
  if (to === "implemented" && !(await listEvidence(db, id)).length) return { ok: false, error: "Upload at least one piece of evidence first." };
  const now = new Date();
  const set: Partial<typeof cqiItems.$inferInsert> = { status: to, updatedAt: now };
  if (to === "endorsed") Object.assign(set, { endorsedBy: actor.id, endorsedAt: now });
  if (to === "recommended") {
    Object.assign(set, { recommendedBy: actor.id, recommendedAt: now, recommendedAction: action });
    if (action === "revision") Object.assign(set, { status: "prepared", endorsedBy: null, endorsedAt: null });
  }
  if (to === "approved") Object.assign(set, { approvedBy: actor.id, approvedAt: now });
  if (to === "implemented") Object.assign(set, { implementedAt: now });
  await db.update(cqiItems).set(set).where(eq(cqiItems.id, id));
  await writeAudit(db, { actorId: actor.id, action: `cqi.${to}`, entity: "cqi_item", entityId: String(id), meta: action ? { action } : undefined });
  return { ok: true, value: undefined };
}

// ---- Evidence ----

export const EVIDENCE_MAX_BYTES = 10 * 1024 * 1024;

/** Checks the real file type (not the name), refuses macros. PDF, PNG, JPEG, DOCX, XLSX. */
export async function sniffEvidence(bytes: Uint8Array, fileName: string): Promise<Result<string>> {
  if (!bytes.length) return { ok: false, error: "The file is empty." };
  if (bytes.length > EVIDENCE_MAX_BYTES) return { ok: false, error: "The file must be 10 MB or smaller." };
  const starts = (sig: number[]) => sig.every((b, i) => bytes[i] === b);
  if (starts([0x25, 0x50, 0x44, 0x46])) return { ok: true, value: "application/pdf" };
  if (starts([0x89, 0x50, 0x4e, 0x47])) return { ok: true, value: "image/png" };
  if (starts([0xff, 0xd8, 0xff])) return { ok: true, value: "image/jpeg" };
  const kind = /\.docx$/i.test(fileName) ? "docx" : /\.xlsx$/i.test(fileName) ? "xlsx" : null;
  if (kind && starts([0x50, 0x4b])) {
    const z = await openOoxml(bytes, kind);
    if (!z.ok) return z;
    return { ok: true, value: kind === "docx" ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" };
  }
  return { ok: false, error: "Upload a PDF, PNG, JPEG, Word (.docx) or Excel (.xlsx) file." };
}

export async function addEvidence(db: DB, actorId: string, id: number, file: { name: string; bytes: Uint8Array }): Promise<Result> {
  const item = await getCqi(db, id);
  if (!item) return { ok: false, error: "Not found." };
  if (item.status !== "approved" && item.status !== "implemented") return { ok: false, error: "Evidence is uploaded once the form is approved." };
  const t = await sniffEvidence(file.bytes, file.name);
  if (!t.ok) return t;
  const fileName = file.name.replace(/[^\w .()-]/g, "_").slice(-120) || "evidence";
  await db.insert(cqiEvidence).values({ itemId: id, fileName, mime: t.value, size: file.bytes.length, data: file.bytes, uploadedBy: actorId });
  await writeAudit(db, { actorId, action: "cqi.evidence", entity: "cqi_item", entityId: String(id), meta: { size: file.bytes.length, mime: t.value } });
  return { ok: true, value: undefined };
}

export async function listEvidence(db: DB, id: number) {
  return db
    .select({ id: cqiEvidence.id, fileName: cqiEvidence.fileName, size: cqiEvidence.size, uploadedAt: cqiEvidence.uploadedAt, by: users.name })
    .from(cqiEvidence)
    .leftJoin(users, eq(users.id, cqiEvidence.uploadedBy))
    .where(eq(cqiEvidence.itemId, id))
    .orderBy(asc(cqiEvidence.id));
}

export async function getEvidenceFile(db: DB, itemId: number, id: number) {
  return (await db.query.cqiEvidence.findFirst({ where: and(eq(cqiEvidence.itemId, itemId), eq(cqiEvidence.id, id)) })) ?? null;
}

// ---- Closing the loop ----

/** The first later term in which the same SO (and the item's course and PI) was assessed, with the proposal. */
export async function findLoop(db: DB, item: CqiItem): Promise<LoopProposal | null> {
  if (!item.baseline || !item.planId) return null;
  const plan = await db.query.soPlans.findFirst({ where: eq(soPlans.id, item.planId) });
  if (!plan) return null;
  const all = (await listTerms(db)).reverse(); // oldest first
  const later = all.slice(all.findIndex((t) => t.id === item.termId) + 1);
  if (!later.length) return null;
  const plans = await db.select().from(soPlans).where(and(eq(soPlans.soId, plan.soId), inArray(soPlans.termId, later.map((t) => t.id))));
  for (const t of later) {
    const p = plans.find((x) => x.termId === t.id);
    if (!p) continue;
    const d = await loadSoData(db, item.programId, p.id);
    if (!d?.sources.length) continue;
    const r = loopProposal(item.baseline, termLabel(t), d, computeSo(d));
    if (r) return r;
  }
  return null;
}

export async function evaluateCqi(db: DB, actor: Actor, id: number, effective: boolean, note: string): Promise<Result> {
  const item = await getCqi(db, id);
  if (!item) return { ok: false, error: "Not found." };
  const chair = actor.roles.includes("dean") || (actor.roles.includes("program_chair") && actor.programIds.includes(item.programId));
  if (!chair) return { ok: false, error: "The Program Chair or the Dean evaluates CQI items." };
  if (item.status !== "implemented" && item.status !== "evaluated") return { ok: false, error: "Only an implemented item can be evaluated." };
  await db
    .update(cqiItems)
    .set({ status: "evaluated", effective, evaluationNote: note.trim().slice(0, 2000), evaluatedBy: actor.id, evaluatedAt: new Date(), updatedAt: new Date() })
    .where(eq(cqiItems.id, id));
  await writeAudit(db, { actorId: actor.id, action: "cqi.evaluate", entity: "cqi_item", entityId: String(id), meta: { effective } });
  return { ok: true, value: undefined };
}

/** A new Prepared item for the next term, following one that was not effective. */
export async function followUpCqi(db: DB, actorId: string, id: number): Promise<Result<{ id: number }>> {
  const item = await getCqi(db, id);
  if (!item) return { ok: false, error: "Not found." };
  if (item.status !== "evaluated" || item.effective !== false) return { ok: false, error: "A follow-up is for an item evaluated as not effective." };
  const existing = await db.query.cqiItems.findFirst({ where: eq(cqiItems.followUpOf, id) });
  if (existing) return { ok: true, value: { id: existing.id } };
  const all = (await listTerms(db)).reverse();
  const nextTerm = all[all.findIndex((t) => t.id === item.termId) + 1] ?? all.find((t) => t.id === item.termId)!;
  const [row] = await db
    .insert(cqiItems)
    .values({
      programId: item.programId,
      termId: nextTerm.id,
      planId: null,
      courseId: item.courseId,
      title: `Follow-up: ${item.title}`,
      baseline: item.baseline,
      sources: item.sources,
      othersSpecify: item.othersSpecify,
      currentState: `${item.currentState}\nThe action "${item.particulars}" was evaluated as not effective${item.evaluationNote ? `: ${item.evaluationNote}` : "."}`,
      followUpOf: id,
      preparedBy: actorId,
    })
    .returning({ id: cqiItems.id });
  await writeAudit(db, { actorId, action: "cqi.follow_up", entity: "cqi_item", entityId: String(row.id), meta: { of: id } });
  return { ok: true, value: row };
}

/** The particulars of a plan's CQI items, for the SO report's "CQI Actions" (disapproved ones left out). */
export async function planCqiActions(db: DB, planId: number) {
  const rows = await db.select().from(cqiItems).where(eq(cqiItems.planId, planId)).orderBy(asc(cqiItems.id));
  return rows.filter((r) => r.particulars && r.recommendedAction !== "disapproval" && !r.draftedBy).map((r) => r.particulars);
}

export async function itemsForFaculty(db: DB, userId: string, programId: number, termId: number) {
  const courses = await taughtCourses(db, userId, termId);
  return (await listCqi(db, programId, termId)).filter((i) => i.courseId !== null && courses.has(i.courseId));
}


/** Names for the form's signature blocks. */
export async function cqiPeople(db: DB, item: CqiItem) {
  const ids = [item.preparedBy, item.endorsedBy, item.recommendedBy, item.approvedBy].filter((x): x is string => !!x);
  const rows = ids.length ? await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, ids)) : [];
  const name = (id: string | null) => rows.find((r) => r.id === id)?.name ?? "";
  return { preparedBy: name(item.preparedBy), endorsedBy: name(item.endorsedBy), recommendedBy: name(item.recommendedBy), approvedBy: name(item.approvedBy) };
}

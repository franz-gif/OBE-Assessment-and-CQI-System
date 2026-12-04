import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "@/db";
import { performanceIndicators, studentOutcomes } from "@/db/schema";
import type { SoSeed } from "@/db/seed-data/outcomes";
import { writeAudit } from "./audit";
import type { Result } from "./users";

export async function listOutcomes(db: DB, programId: number) {
  const sos = await db.select().from(studentOutcomes).where(eq(studentOutcomes.programId, programId)).orderBy(asc(studentOutcomes.number));
  const pis = sos.length
    ? await db
        .select()
        .from(performanceIndicators)
        .where(inArray(performanceIndicators.soId, sos.map((s) => s.id)))
        .orderBy(asc(performanceIndicators.sort), asc(performanceIndicators.id))
    : [];
  return sos.map((so) => ({ ...so, pis: pis.filter((p) => p.soId === so.id) }));
}

/** Inserts the SOs and PIs only when the program has none, so re-running the seed never overwrites edits. */
export async function seedOutcomes(db: DB, programId: number, data: SoSeed[]) {
  if ((await db.select({ id: studentOutcomes.id }).from(studentOutcomes).where(eq(studentOutcomes.programId, programId)).limit(1)).length) return false;
  await db.transaction(async (tx) => {
    for (const so of data) {
      const [row] = await tx
        .insert(studentOutcomes)
        .values({ programId, number: so.number, statement: so.statement })
        .returning({ id: studentOutcomes.id });
      await tx.insert(performanceIndicators).values(
        so.pis.map((p, i) => ({ soId: row.id, code: p.code, statement: p.statement, sort: i, active: p.active ?? true, note: p.note ?? "" })),
      );
    }
  });
  return true;
}

const statement = z.string().trim().min(3, "Enter the statement.").max(500);
const firstError = (e: z.ZodError) => e.issues[0]?.message ?? "Invalid input.";

const soIn = (programId: number, id: number) => and(eq(studentOutcomes.id, id), eq(studentOutcomes.programId, programId));

export async function addOutcome(db: DB, actorId: string, programId: number, raw: unknown): Promise<Result<{ id: number }>> {
  const p = z.object({ number: z.coerce.number().int().min(1, "SO number must be 1 or more.").max(30), statement }).safeParse(raw);
  if (!p.success) return { ok: false, error: firstError(p.error) };
  if (await db.query.studentOutcomes.findFirst({ where: and(eq(studentOutcomes.programId, programId), eq(studentOutcomes.number, p.data.number)) }))
    return { ok: false, error: `SO ${p.data.number} already exists.` };
  const [row] = await db.insert(studentOutcomes).values({ programId, ...p.data }).returning({ id: studentOutcomes.id });
  await writeAudit(db, { actorId, action: "so.create", entity: "student_outcome", entityId: String(row.id), meta: { programId, ...p.data } });
  return { ok: true, value: { id: row.id } };
}

/** id must belong to programId: the caller checked access to that program, not to the SO. */
export async function updateOutcome(db: DB, actorId: string, programId: number, id: number, raw: unknown): Promise<Result> {
  const p = statement.safeParse(raw);
  if (!p.success) return { ok: false, error: firstError(p.error) };
  const before = await db.query.studentOutcomes.findFirst({ where: soIn(programId, id) });
  if (!before) return { ok: false, error: "Student outcome not found." };
  await db.update(studentOutcomes).set({ statement: p.data }).where(eq(studentOutcomes.id, id));
  await writeAudit(db, { actorId, action: "so.update", entity: "student_outcome", entityId: String(id), meta: { before: before.statement, after: p.data } });
  return { ok: true, value: undefined };
}

/** Descriptors for ratings 1-6; all blank resets the PI to the plain scale labels. */
export async function saveRubric(db: DB, actorId: string, programId: number, piId: number, raw: unknown): Promise<Result> {
  const p = z.array(z.string().trim().max(600)).length(6).safeParse(raw);
  if (!p.success) return { ok: false, error: "Enter a descriptor for each rating (each at most 600 characters)." };
  const pi = await db.query.performanceIndicators.findFirst({ where: eq(performanceIndicators.id, piId) });
  if (!pi || !(await db.query.studentOutcomes.findFirst({ where: soIn(programId, pi.soId) }))) return { ok: false, error: "Performance indicator not found." };
  const rubric = p.data.every((d) => !d) ? null : p.data;
  await db.update(performanceIndicators).set({ rubric }).where(eq(performanceIndicators.id, piId));
  await writeAudit(db, { actorId, action: "pi.rubric", entity: "performance_indicator", entityId: String(piId), meta: { rubric } });
  return { ok: true, value: undefined };
}

export const piInput = z.object({
  code: z.string().trim().max(20).transform((c) => c || null),
  statement,
  active: z.boolean(),
  note: z.string().trim().max(200),
});

export async function savePi(db: DB, actorId: string, programId: number, target: { id: number } | { soId: number }, raw: unknown): Promise<Result<{ id: number }>> {
  const p = piInput.safeParse(raw);
  if (!p.success) return { ok: false, error: firstError(p.error) };
  if ("id" in target) {
    const before = await db.query.performanceIndicators.findFirst({ where: eq(performanceIndicators.id, target.id) });
    if (!before || !(await db.query.studentOutcomes.findFirst({ where: soIn(programId, before.soId) })))
      return { ok: false, error: "Performance indicator not found." };
    await db.update(performanceIndicators).set(p.data).where(eq(performanceIndicators.id, target.id));
    await writeAudit(db, {
      actorId,
      action: "pi.update",
      entity: "performance_indicator",
      entityId: String(target.id),
      meta: { before: { code: before.code, statement: before.statement, active: before.active }, after: p.data },
    });
    return { ok: true, value: { id: target.id } };
  }
  if (!(await db.query.studentOutcomes.findFirst({ where: soIn(programId, target.soId) })))
    return { ok: false, error: "Student outcome not found." };
  const sort = (await db.select({ id: performanceIndicators.id }).from(performanceIndicators).where(eq(performanceIndicators.soId, target.soId))).length;
  const [row] = await db
    .insert(performanceIndicators)
    .values({ soId: target.soId, ...p.data, sort })
    .returning({ id: performanceIndicators.id });
  await writeAudit(db, { actorId, action: "pi.create", entity: "performance_indicator", entityId: String(row.id), meta: p.data });
  return { ok: true, value: { id: row.id } };
}

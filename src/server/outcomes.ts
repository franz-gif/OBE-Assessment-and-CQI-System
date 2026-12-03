import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "@/db";
import { performanceIndicators, studentOutcomes } from "@/db/schema";
import type { SoSeed } from "@/db/seed-data/outcomes";
import { writeAudit } from "./audit";
import type { Result } from "./users";

export async function listOutcomes(db: DB) {
  const sos = await db.select().from(studentOutcomes).orderBy(asc(studentOutcomes.number));
  const pis = await db
    .select()
    .from(performanceIndicators)
    .orderBy(asc(performanceIndicators.sort), asc(performanceIndicators.id));
  return sos.map((so) => ({ ...so, pis: pis.filter((p) => p.soId === so.id) }));
}

/** Inserts the SOs and PIs only when the table is empty, so re-running the seed never overwrites edits. */
export async function seedOutcomes(db: DB, data: SoSeed[]) {
  if ((await db.select({ id: studentOutcomes.id }).from(studentOutcomes).limit(1)).length) return false;
  await db.transaction(async (tx) => {
    for (const so of data) {
      const [row] = await tx
        .insert(studentOutcomes)
        .values({ number: so.number, statement: so.statement })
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

export async function updateOutcome(db: DB, actorId: string, id: number, raw: unknown): Promise<Result> {
  const p = statement.safeParse(raw);
  if (!p.success) return { ok: false, error: firstError(p.error) };
  const before = await db.query.studentOutcomes.findFirst({ where: eq(studentOutcomes.id, id) });
  if (!before) return { ok: false, error: "Student outcome not found." };
  await db.update(studentOutcomes).set({ statement: p.data }).where(eq(studentOutcomes.id, id));
  await writeAudit(db, { actorId, action: "so.update", entity: "student_outcome", entityId: String(id), meta: { before: before.statement, after: p.data } });
  return { ok: true, value: undefined };
}

export const piInput = z.object({
  code: z.string().trim().max(20).transform((c) => c || null),
  statement,
  active: z.boolean(),
  note: z.string().trim().max(200),
});

export async function savePi(db: DB, actorId: string, target: { id: number } | { soId: number }, raw: unknown): Promise<Result<{ id: number }>> {
  const p = piInput.safeParse(raw);
  if (!p.success) return { ok: false, error: firstError(p.error) };
  if ("id" in target) {
    const before = await db.query.performanceIndicators.findFirst({ where: eq(performanceIndicators.id, target.id) });
    if (!before) return { ok: false, error: "Performance indicator not found." };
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
  if (!(await db.query.studentOutcomes.findFirst({ where: eq(studentOutcomes.id, target.soId) })))
    return { ok: false, error: "Student outcome not found." };
  const sort = (await db.select({ id: performanceIndicators.id }).from(performanceIndicators).where(eq(performanceIndicators.soId, target.soId))).length;
  const [row] = await db
    .insert(performanceIndicators)
    .values({ soId: target.soId, ...p.data, sort })
    .returning({ id: performanceIndicators.id });
  await writeAudit(db, { actorId, action: "pi.create", entity: "performance_indicator", entityId: String(row.id), meta: p.data });
  return { ok: true, value: { id: row.id } };
}

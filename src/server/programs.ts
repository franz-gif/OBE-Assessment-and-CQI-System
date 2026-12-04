import { asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "@/db";
import { programs, userPrograms } from "@/db/schema";
import { writeAudit } from "./audit";
import type { Result } from "./users";

export const DEFAULT_PROGRAM = {
  code: "BSIT",
  name: "Bachelor of Science in Information Technology",
  department: "Information Technology",
};

// The other CCS programs; their SOs and maps are entered or imported by their Program Chairs.
export const OTHER_PROGRAMS = [
  { code: "BSCS", name: "Bachelor of Science in Computer Science", department: "Computer Science" },
  { code: "BSEMC", name: "Bachelor of Science in Entertainment and Multimedia Computing", department: "Entertainment and Multimedia Computing" },
  { code: "BSDSA", name: "Bachelor of Science in Data Science and Analytics", department: "Data Science and Analytics" },
];

export type Program = typeof programs.$inferSelect;

export async function listPrograms(db: DB, opts: { activeOnly?: boolean } = {}) {
  return db
    .select()
    .from(programs)
    .where(opts.activeOnly ? eq(programs.active, true) : undefined)
    .orderBy(asc(programs.code));
}

export async function getProgramIds(db: DB, userId: string) {
  return (await db.select({ id: userPrograms.programId }).from(userPrograms).where(eq(userPrograms.userId, userId))).map((r) => r.id);
}

/** The program a page shows: the one named in ?program=, else the user's first program, else the first active one. */
export async function pickProgram(db: DB, code: string | string[] | undefined, mine: number[]) {
  const all = await listPrograms(db, { activeOnly: true });
  const wanted = typeof code === "string" ? all.find((p) => p.code.toLowerCase() === code.toLowerCase()) : undefined;
  return { all, program: wanted ?? all.find((p) => mine.includes(p.id)) ?? all[0] ?? null };
}

export const programInput = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][A-Z0-9-]{1,14}$/, "Program code: 2-15 letters or digits, e.g. BSCS."),
  name: z.string().trim().min(5, "Enter the program name.").max(200),
  department: z.string().trim().max(200),
  active: z.boolean(),
});

export async function saveProgram(db: DB, actorId: string, id: number | null, raw: unknown): Promise<Result<{ id: number }>> {
  const p = programInput.safeParse(raw);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Invalid input." };
  const clash = await db.query.programs.findFirst({ where: eq(programs.code, p.data.code) });
  if (clash && clash.id !== id) return { ok: false, error: `${p.data.code} already exists.` };
  if (id === null) {
    const [row] = await db.insert(programs).values(p.data).returning({ id: programs.id });
    await writeAudit(db, { actorId, action: "program.create", entity: "program", entityId: String(row.id), meta: p.data });
    return { ok: true, value: { id: row.id } };
  }
  const before = await db.query.programs.findFirst({ where: eq(programs.id, id) });
  if (!before) return { ok: false, error: "Program not found." };
  await db.update(programs).set(p.data).where(eq(programs.id, id));
  await writeAudit(db, {
    actorId,
    action: "program.update",
    entity: "program",
    entityId: String(id),
    meta: { before: { code: before.code, name: before.name, department: before.department, active: before.active }, after: p.data },
  });
  return { ok: true, value: { id } };
}

/** Replaces a user's programs. Unknown program ids are ignored. */
export async function setUserPrograms(db: DB, userId: string, ids: number[]) {
  const valid = ids.length ? (await db.select({ id: programs.id }).from(programs).where(inArray(programs.id, ids))).map((r) => r.id) : [];
  await db.delete(userPrograms).where(eq(userPrograms.userId, userId));
  if (valid.length) await db.insert(userPrograms).values(valid.map((programId) => ({ userId, programId })));
  return valid;
}


import { desc, eq, ne } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "@/db";
import { SEMESTERS, terms } from "@/db/schema";
import { writeAudit } from "./audit";
import type { Result } from "./users";

export type Term = typeof terms.$inferSelect;

/** "2nd Semester, SY 2025-2026", as the reports print it ("Time of Data Collection"). */
export const termLabel = (t: Pick<Term, "semester" | "schoolYear">) => `${t.semester}, SY ${t.schoolYear}`;

/** Newest first: by school year, then Summer, 2nd, 1st. */
export async function listTerms(db: DB) {
  const rows = await db.select().from(terms).orderBy(desc(terms.schoolYear));
  return rows.sort((a, b) => b.schoolYear.localeCompare(a.schoolYear) || SEMESTERS.indexOf(b.semester) - SEMESTERS.indexOf(a.semester));
}

/** The term a page shows: ?term=id, else the current term, else the newest. */
export async function pickTerm(db: DB, id: string | string[] | undefined) {
  const all = await listTerms(db);
  const wanted = typeof id === "string" ? all.find((t) => String(t.id) === id) : undefined;
  return { all, term: wanted ?? all.find((t) => t.isCurrent) ?? all[0] ?? null };
}

export const termInput = z.object({
  semester: z.enum(SEMESTERS, "Choose the semester."),
  schoolYear: z
    .string()
    .trim()
    .regex(/^(\d{4})-(\d{4})$/, "School year must look like 2025-2026.")
    .refine((y) => Number(y.slice(5)) === Number(y.slice(0, 4)) + 1, "The second year must follow the first, e.g. 2025-2026."),
  isCurrent: z.boolean(),
});

export async function saveTerm(db: DB, actorId: string, id: number | null, raw: unknown): Promise<Result<{ id: number }>> {
  const p = termInput.safeParse(raw);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Invalid input." };
  const clash = (await listTerms(db)).find((t) => t.semester === p.data.semester && t.schoolYear === p.data.schoolYear);
  if (clash && clash.id !== id) return { ok: false, error: `${termLabel(p.data)} already exists.` };
  if (id !== null && !(await db.query.terms.findFirst({ where: eq(terms.id, id) }))) return { ok: false, error: "Term not found." };
  const saved = await db.transaction(async (tx) => {
    const tid = id === null ? (await tx.insert(terms).values(p.data).returning({ id: terms.id }))[0].id : id;
    if (id !== null) await tx.update(terms).set(p.data).where(eq(terms.id, id));
    // Only one current term.
    if (p.data.isCurrent) await tx.update(terms).set({ isCurrent: false }).where(ne(terms.id, tid));
    return tid;
  });
  await writeAudit(db, { actorId, action: id === null ? "term.create" : "term.update", entity: "term", entityId: String(saved), meta: p.data });
  return { ok: true, value: { id: saved } };
}

import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "@/db";
import { courses, curriculumMap, MAP_LEVELS, planSources, programs, sections, studentOutcomes } from "@/db/schema";
import { writeAudit } from "./audit";
import type { Result } from "./users";
import type { MapLevel } from "./curriculum-import";

export async function getCurriculum(db: DB, programId: number) {
  const sos = await db.select().from(studentOutcomes).where(eq(studentOutcomes.programId, programId)).orderBy(asc(studentOutcomes.number));
  const cs = await db.select().from(courses).where(eq(courses.programId, programId)).orderBy(asc(courses.sort), asc(courses.id));
  const map = cs.length ? await db.select().from(curriculumMap).where(inArray(curriculumMap.courseId, cs.map((c) => c.id))) : [];
  const soNumber = new Map(sos.map((s) => [s.id, s.number]));
  // Keep each year group together (in order of first appearance) even when a course added later sorts last.
  const groupOrder = [...new Set(cs.map((c) => c.yearGroup))];
  cs.sort((a, b) => groupOrder.indexOf(a.yearGroup) - groupOrder.indexOf(b.yearGroup));
  return {
    sos,
    courses: cs.map((c) => ({
      ...c,
      levels: Object.fromEntries(map.filter((m) => m.courseId === c.id).map((m) => [soNumber.get(m.soId)!, m.level])) as Record<number, MapLevel>,
    })),
  };
}

export type Curriculum = Awaited<ReturnType<typeof getCurriculum>>;

export async function getCourse(db: DB, id: number) {
  return Number.isSafeInteger(id) ? db.query.courses.findFirst({ where: eq(courses.id, id) }) : undefined;
}

// Only web links: a javascript: or file: link in a cell must never become a clickable href.
const url = z
  .string()
  .trim()
  .max(2000)
  .nullable()
  .transform((u) => (u ? u : null))
  .refine((u) => u === null || /^https?:\/\//i.test(u), "Links must start with http:// or https://.");

export const courseInput = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2,5}\s*\d{3}[A-Z]?$/, "Course code must look like CIT 403 or CITE 005A.")
    .transform((c) => c.replace(/^([A-Z]+)\s*/, "$1 ")),
  title: z.string().trim().min(2, "Enter the course title.").max(200),
  yearGroup: z.string().trim().min(2, "Enter the year level or group.").max(100),
  syllabusUrl: url,
  wlapUrl: url,
  labManualUrl: url,
});

const firstError = (e: z.ZodError) => e.issues[0]?.message ?? "Invalid input.";

export const importInput = z.object({
  courses: z
    .array(
      courseInput.extend({
        levels: z.record(z.string().regex(/^\d+$/), z.enum(MAP_LEVELS)),
        // Links from the file that are not web links are dropped rather than failing the import.
        syllabusUrl: z.string().nullable().transform((u) => (u && /^https?:\/\//i.test(u) ? u : null)),
        wlapUrl: z.string().nullable().transform((u) => (u && /^https?:\/\//i.test(u) ? u : null)),
        labManualUrl: z.string().nullable().transform((u) => (u && /^https?:\/\//i.test(u) ? u : null)),
      }),
    )
    .min(1, "The file has no courses.")
    .max(500),
  names: z.array(z.string().trim().max(200)).max(100),
});

export const SO_PLACEHOLDER = "Statement not entered yet.";

/**
 * Applies a parsed curriculum map to one program: courses are matched by code (created or updated), their I/E/D
 * marks are replaced by the file's, and the names under the map are stored. Courses not in the file are left as
 * they are. SOs the program does not have yet are created with a placeholder statement, to fill in under Outcomes.
 */
export async function applyCurriculumImport(
  db: DB,
  actorId: string,
  programId: number,
  raw: unknown,
): Promise<Result<{ created: number; updated: number; untouched: string[]; newSos: number[] }>> {
  const p = importInput.safeParse(raw);
  if (!p.success) return { ok: false, error: firstError(p.error) };
  if (!(await db.query.programs.findFirst({ where: eq(programs.id, programId) }))) return { ok: false, error: "Program not found." };
  const sos = await db.select().from(studentOutcomes).where(eq(studentOutcomes.programId, programId));
  const soId = new Map(sos.map((s) => [String(s.number), s.id]));
  const newSos = [...new Set(p.data.courses.flatMap((c) => Object.keys(c.levels)))].filter((n) => !soId.has(n)).map(Number).sort((a, b) => a - b);
  if (newSos.some((n) => n < 1 || n > 30)) return { ok: false, error: "SO numbers must be between 1 and 30." };

  let created = 0;
  let updated = 0;
  await db.transaction(async (tx) => {
    for (const n of newSos) {
      const [row] = await tx.insert(studentOutcomes).values({ programId, number: n, statement: SO_PLACEHOLDER }).returning({ id: studentOutcomes.id });
      soId.set(String(n), row.id);
    }
    for (const [i, c] of p.data.courses.entries()) {
      const { levels, ...fields } = c;
      const existing = await tx.query.courses.findFirst({ where: and(eq(courses.programId, programId), eq(courses.code, c.code)) });
      let id: number;
      if (existing) {
        await tx.update(courses).set({ ...fields, sort: i }).where(eq(courses.id, existing.id));
        id = existing.id;
        updated++;
      } else {
        [{ id }] = await tx.insert(courses).values({ ...fields, programId, sort: i }).returning({ id: courses.id });
        created++;
      }
      await tx.delete(curriculumMap).where(eq(curriculumMap.courseId, id));
      const rows = Object.entries(levels).map(([n, level]) => ({ courseId: id, soId: soId.get(n)!, level }));
      if (rows.length) await tx.insert(curriculumMap).values(rows);
    }
    await tx.update(programs).set({ mapNames: p.data.names }).where(eq(programs.id, programId));
  });
  const codes = new Set(p.data.courses.map((c) => c.code));
  const untouched = (await db.select({ code: courses.code }).from(courses).where(eq(courses.programId, programId))).map((c) => c.code).filter((c) => !codes.has(c));
  await writeAudit(db, { actorId, action: "curriculum.import", entity: "curriculum_map", entityId: String(programId), meta: { created, updated, untouched: untouched.length, newSos } });
  return { ok: true, value: { created, updated, untouched, newSos } };
}

/** Saves the grid: every course x SO cell, "" meaning not mapped. Only real changes are written. */
export async function saveMapLevels(
  db: DB,
  actorId: string,
  programId: number,
  cells: { courseId: number; soId: number; level: string }[],
): Promise<Result<{ changed: number }>> {
  const valid = z.array(z.object({ courseId: z.number().int(), soId: z.number().int(), level: z.enum(["", ...MAP_LEVELS]) })).safeParse(cells);
  if (!valid.success) return { ok: false, error: "Each cell must be I, E, D or empty." };
  const cur = await getCurriculum(db, programId);
  const courseIds = new Set(cur.courses.map((c) => c.id));
  const soIds = new Set(cur.sos.map((s) => s.id));
  if (valid.data.some((c) => !courseIds.has(c.courseId) || !soIds.has(c.soId))) return { ok: false, error: "A cell does not belong to this program's map." };
  const current = courseIds.size ? await db.select().from(curriculumMap).where(inArray(curriculumMap.courseId, [...courseIds])) : [];
  const key = (c: number, s: number) => `${c}:${s}`;
  const now = new Map(current.map((m) => [key(m.courseId, m.soId), m.level as string]));
  const changes = valid.data.filter((c) => (now.get(key(c.courseId, c.soId)) ?? "") !== c.level);
  await db.transaction(async (tx) => {
    for (const c of changes) {
      await tx.delete(curriculumMap).where(and(eq(curriculumMap.courseId, c.courseId), eq(curriculumMap.soId, c.soId)));
      if (c.level) await tx.insert(curriculumMap).values({ courseId: c.courseId, soId: c.soId, level: c.level as MapLevel });
    }
  });
  if (changes.length)
    await writeAudit(db, { actorId, action: "curriculum.update", entity: "curriculum_map", entityId: String(programId), meta: { changes: changes.map((c) => ({ ...c, before: now.get(key(c.courseId, c.soId)) ?? "" })) } });
  return { ok: true, value: { changed: changes.length } };
}

const courseIn = (programId: number, id: number) => and(eq(courses.id, id), eq(courses.programId, programId));

export async function saveCourse(db: DB, actorId: string, programId: number, id: number | null, raw: unknown): Promise<Result<{ id: number }>> {
  const p = courseInput.safeParse(raw);
  if (!p.success) return { ok: false, error: firstError(p.error) };
  const clash = await db.query.courses.findFirst({ where: and(eq(courses.programId, programId), eq(courses.code, p.data.code)) });
  if (clash && clash.id !== id) return { ok: false, error: `${p.data.code} already exists.` };
  if (id === null) {
    if (!(await db.query.programs.findFirst({ where: eq(programs.id, programId) }))) return { ok: false, error: "Program not found." };
    const sort = (await db.select({ id: courses.id }).from(courses).where(eq(courses.programId, programId))).length;
    const [row] = await db.insert(courses).values({ ...p.data, programId, sort }).returning({ id: courses.id });
    await writeAudit(db, { actorId, action: "course.create", entity: "course", entityId: String(row.id), meta: p.data });
    return { ok: true, value: { id: row.id } };
  }
  const before = await db.query.courses.findFirst({ where: courseIn(programId, id) });
  if (!before) return { ok: false, error: "Course not found." };
  await db.update(courses).set(p.data).where(eq(courses.id, id));
  await writeAudit(db, { actorId, action: "course.update", entity: "course", entityId: String(id), meta: { before, after: p.data } });
  return { ok: true, value: { id } };
}

export async function deleteCourse(db: DB, actorId: string, programId: number, id: number): Promise<Result> {
  const before = await db.query.courses.findFirst({ where: courseIn(programId, id) });
  if (!before) return { ok: false, error: "Course not found." };
  if (await db.query.sections.findFirst({ where: eq(sections.courseId, id) }))
    return { ok: false, error: `${before.code} has sections. Delete its sections first.` };
  if (await db.query.planSources.findFirst({ where: eq(planSources.courseId, id) }))
    return { ok: false, error: `${before.code} is a source in an SO assessment plan. Remove it from the plan first.` };
  await db.delete(courses).where(eq(courses.id, id));
  await writeAudit(db, { actorId, action: "course.delete", entity: "course", entityId: String(id), meta: { code: before.code, title: before.title } });
  return { ok: true, value: undefined };
}

export async function saveMapNames(db: DB, actorId: string, programId: number, names: string[], print: boolean): Promise<Result> {
  const clean = names.map((n) => n.trim().slice(0, 200)).filter(Boolean).slice(0, 100);
  const r = await db.update(programs).set({ mapNames: clean, printMapNames: print }).where(eq(programs.id, programId)).returning({ id: programs.id });
  if (!r.length) return { ok: false, error: "Program not found." };
  await writeAudit(db, { actorId, action: "curriculum.names", entity: "program", entityId: String(programId), meta: { count: clean.length, print } });
  return { ok: true, value: undefined };
}

import { and, asc, count, eq, inArray, notInArray } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "@/db";
import { courses, enrollments, sections, students, terms, users } from "@/db/schema";
import { writeAudit } from "./audit";
import type { Result } from "./users";

const firstError = (e: z.ZodError) => e.issues[0]?.message ?? "Invalid input.";

/** Sections of one program in one term, with course, faculty and class size (no student names). */
export async function listSections(db: DB, programId: number, termId: number) {
  const rows = await db
    .select({
      id: sections.id,
      name: sections.name,
      courseId: courses.id,
      courseCode: courses.code,
      courseTitle: courses.title,
      facultyId: sections.facultyId,
      facultyName: users.name,
    })
    .from(sections)
    .innerJoin(courses, eq(courses.id, sections.courseId))
    .leftJoin(users, eq(users.id, sections.facultyId))
    .where(and(eq(courses.programId, programId), eq(sections.termId, termId)))
    .orderBy(asc(courses.sort), asc(courses.code), asc(sections.name));
  const sizes = await classSizes(db, rows.map((r) => r.id));
  return rows.map((r) => ({ ...r, size: sizes.get(r.id) ?? 0 }));
}

async function classSizes(db: DB, ids: number[]) {
  if (!ids.length) return new Map<number, number>();
  const c = await db.select({ id: enrollments.sectionId, n: count() }).from(enrollments).where(inArray(enrollments.sectionId, ids)).groupBy(enrollments.sectionId);
  return new Map(c.map((r) => [r.id, Number(r.n)]));
}

/** A user's own sections in a term, across programs. */
export async function mySections(db: DB, userId: string, termId: number) {
  const rows = await db
    .select({ id: sections.id, name: sections.name, courseCode: courses.code, courseTitle: courses.title, programId: courses.programId, submittedAt: sections.submittedAt })
    .from(sections)
    .innerJoin(courses, eq(courses.id, sections.courseId))
    .where(and(eq(sections.facultyId, userId), eq(sections.termId, termId)))
    .orderBy(asc(courses.code), asc(sections.name));
  const sizes = await classSizes(db, rows.map((r) => r.id));
  return rows.map((r) => ({ ...r, size: sizes.get(r.id) ?? 0 }));
}

/** One section with what access checks need (programId, facultyId). */
export async function getSection(db: DB, id: number) {
  if (!Number.isSafeInteger(id)) return undefined;
  const [row] = await db
    .select({ section: sections, course: courses, term: terms, facultyName: users.name })
    .from(sections)
    .innerJoin(courses, eq(courses.id, sections.courseId))
    .innerJoin(terms, eq(terms.id, sections.termId))
    .leftJoin(users, eq(users.id, sections.facultyId))
    .where(eq(sections.id, id));
  return row && { ...row.section, programId: row.course.programId, course: row.course, term: row.term, facultyName: row.facultyName };
}

/** Users who can be assigned to teach: active, with the Faculty role. */
export async function listFaculty(db: DB) {
  const all = await db.select({ id: users.id, name: users.name, roles: users.roles, active: users.active }).from(users).orderBy(asc(users.name));
  return all.filter((u) => u.active && u.roles.includes("faculty")).map(({ id, name }) => ({ id, name }));
}

export const sectionInput = z.object({
  termId: z.coerce.number().int().positive("Choose the term."),
  courseId: z.coerce.number().int().positive("Choose the course."),
  name: z.string().trim().min(1, "Enter the section name.").max(40),
  facultyId: z
    .string()
    .transform((s) => s || null)
    .pipe(z.uuid().nullable()),
});

/** programId is the program the caller may manage: the course must belong to it. */
export async function saveSection(db: DB, actorId: string, programId: number, id: number | null, raw: unknown): Promise<Result<{ id: number }>> {
  const p = sectionInput.safeParse(raw);
  if (!p.success) return { ok: false, error: firstError(p.error) };
  const course = await db.query.courses.findFirst({ where: and(eq(courses.id, p.data.courseId), eq(courses.programId, programId)) });
  if (!course) return { ok: false, error: "Course not found in this program." };
  if (!(await db.query.terms.findFirst({ where: eq(terms.id, p.data.termId) }))) return { ok: false, error: "Term not found." };
  if (p.data.facultyId && !(await listFaculty(db)).some((f) => f.id === p.data.facultyId))
    return { ok: false, error: "Choose an active user with the Faculty role." };
  const clash = await db.query.sections.findFirst({
    where: and(eq(sections.termId, p.data.termId), eq(sections.courseId, p.data.courseId), eq(sections.name, p.data.name)),
  });
  if (clash && clash.id !== id) return { ok: false, error: `${course.code} ${p.data.name} already exists in this term.` };
  if (id === null) {
    const [row] = await db.insert(sections).values(p.data).returning({ id: sections.id });
    await writeAudit(db, { actorId, action: "section.create", entity: "section", entityId: String(row.id), meta: p.data });
    return { ok: true, value: { id: row.id } };
  }
  const before = await getSection(db, id);
  if (!before || before.programId !== programId) return { ok: false, error: "Section not found." };
  await db.update(sections).set(p.data).where(eq(sections.id, id));
  await writeAudit(db, {
    actorId,
    action: "section.update",
    entity: "section",
    entityId: String(id),
    meta: { before: { courseId: before.courseId, name: before.name, facultyId: before.facultyId }, after: p.data },
  });
  return { ok: true, value: { id } };
}

/** Only empty sections can be deleted, so a roster (and later its ratings) is never lost by accident. */
export async function deleteSection(db: DB, actorId: string, programId: number, id: number): Promise<Result> {
  const s = await getSection(db, id);
  if (!s || s.programId !== programId) return { ok: false, error: "Section not found." };
  if ((await classSizes(db, [id])).get(id)) return { ok: false, error: "Remove the students first. Only empty sections can be deleted." };
  await db.delete(sections).where(eq(sections.id, id));
  await writeAudit(db, { actorId, action: "section.delete", entity: "section", entityId: String(id), meta: { courseId: s.courseId, name: s.name } });
  return { ok: true, value: undefined };
}

// ---- Rosters. Callers check canSeeStudents first. Audit entries hold counts, never names. ----

export async function getRoster(db: DB, sectionId: number) {
  return db
    .select({ id: students.id, studentNo: students.studentNo, name: students.name })
    .from(enrollments)
    .innerJoin(students, eq(students.id, enrollments.studentId))
    .where(eq(enrollments.sectionId, sectionId))
    .orderBy(asc(enrollments.sort), asc(students.name));
}

const rosterRows = z
  .array(z.object({ studentNo: z.string().trim().min(1).max(30), name: z.string().trim().min(1).max(150) }))
  .min(1, "The roster is empty.")
  .max(500);

/**
 * Adds the file's students to the section (matched by student number; names are updated) in file order.
 * Students not in the file stay unless removeMissing is set.
 */
export async function applyRoster(
  db: DB,
  actorId: string,
  sectionId: number,
  raw: unknown,
  removeMissing: boolean,
): Promise<Result<{ added: number; updated: number; removed: number; kept: number }>> {
  const p = rosterRows.safeParse(raw);
  if (!p.success) return { ok: false, error: firstError(p.error) };
  if (new Set(p.data.map((r) => r.studentNo)).size !== p.data.length) return { ok: false, error: "A student number appears twice." };
  if (!(await db.query.sections.findFirst({ where: eq(sections.id, sectionId) }))) return { ok: false, error: "Section not found." };

  const result = await db.transaction(async (tx) => {
    let added = 0;
    let updated = 0;
    const before = new Set((await tx.select({ id: enrollments.studentId }).from(enrollments).where(eq(enrollments.sectionId, sectionId))).map((r) => r.id));
    const ids: number[] = [];
    for (const [i, r] of p.data.entries()) {
      const existing = await tx.query.students.findFirst({ where: eq(students.studentNo, r.studentNo) });
      let id: number;
      if (existing) {
        id = existing.id;
        if (existing.name !== r.name) await tx.update(students).set({ name: r.name }).where(eq(students.id, id));
      } else id = (await tx.insert(students).values(r).returning({ id: students.id }))[0].id;
      ids.push(id);
      if (before.has(id)) {
        updated++;
        await tx.update(enrollments).set({ sort: i }).where(and(eq(enrollments.sectionId, sectionId), eq(enrollments.studentId, id)));
      } else {
        added++;
        await tx.insert(enrollments).values({ sectionId, studentId: id, sort: i });
      }
    }
    const missing = [...before].filter((id) => !ids.includes(id));
    if (removeMissing && missing.length)
      await tx.delete(enrollments).where(and(eq(enrollments.sectionId, sectionId), notInArray(enrollments.studentId, ids)));
    // Students kept from before go after the file's students.
    if (!removeMissing)
      for (const [i, id] of missing.entries())
        await tx.update(enrollments).set({ sort: ids.length + i }).where(and(eq(enrollments.sectionId, sectionId), eq(enrollments.studentId, id)));
    return { added, updated, removed: removeMissing ? missing.length : 0, kept: removeMissing ? 0 : missing.length };
  });
  await writeAudit(db, { actorId, action: "roster.import", entity: "section", entityId: String(sectionId), meta: result });
  return { ok: true, value: result };
}

export async function addStudent(db: DB, actorId: string, sectionId: number, raw: unknown): Promise<Result> {
  const p = rosterRows.element.safeParse(raw);
  if (!p.success) return { ok: false, error: "Enter the student number and name." };
  const roster = await getRoster(db, sectionId);
  if (roster.some((r) => r.studentNo === p.data.studentNo)) return { ok: false, error: "This student is already in the section." };
  const existing = await db.query.students.findFirst({ where: eq(students.studentNo, p.data.studentNo) });
  const id = existing?.id ?? (await db.insert(students).values(p.data).returning({ id: students.id }))[0].id;
  if (existing && existing.name !== p.data.name) await db.update(students).set({ name: p.data.name }).where(eq(students.id, id));
  await db.insert(enrollments).values({ sectionId, studentId: id, sort: roster.length });
  await writeAudit(db, { actorId, action: "roster.add", entity: "section", entityId: String(sectionId), meta: { studentId: id } });
  return { ok: true, value: undefined };
}

export async function removeStudent(db: DB, actorId: string, sectionId: number, studentId: number): Promise<Result> {
  const r = await db
    .delete(enrollments)
    .where(and(eq(enrollments.sectionId, sectionId), eq(enrollments.studentId, studentId)))
    .returning({ id: enrollments.studentId });
  if (!r.length) return { ok: false, error: "Student not found in this section." };
  await writeAudit(db, { actorId, action: "roster.remove", entity: "section", entityId: String(sectionId), meta: { studentId } });
  return { ok: true, value: undefined };
}

import { createHash } from "node:crypto";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { DB } from "@/db";
import { enrollments, programs, ratings, sections, soSnapshots, students, users, type Signatory } from "@/db/schema";
import { soResult, type SourceInput } from "@/lib/attainment";
import { getPlan } from "./plans";
import { termLabel } from "./terms";
import { writeAudit } from "./audit";

/** Everything one SO result is computed from; frozen as-is in a snapshot. Contains student names: access-checked. */
export type SoData = {
  program: { code: string; name: string; department: string };
  term: string;
  so: { number: number; statement: string };
  targetPct: number;
  expectedMeanPct: number;
  targetSource: string;
  signatories: Signatory[];
  sources: {
    label: string; // "Application Development and Emerging Technologies (CITE 006)", as in the references
    courseId: number;
    courseCode: string;
    courseTitle: string;
    level: "D" | "E" | "I" | null;
    x: number;
    pis: { id: number; code: string | null; statement: string; weight: number }[];
    sections: { name: string; faculty: string | null; submitted: boolean; size: number }[];
    excluded: { name: string; reason: string }[];
    students: { studentNo: string; name: string; section: string; ratings: (number | null)[] }[];
  }[];
};

export async function loadSoData(db: DB, programId: number, planId: number): Promise<SoData | null> {
  const p = await getPlan(db, programId, planId);
  if (!p) return null;
  const program = (await db.query.programs.findFirst({ where: eq(programs.id, programId) }))!;
  const secIds = p.sources.flatMap((s) => s.sections.filter((x) => x.included).map((x) => x.id));
  const roster = secIds.length
    ? await db
        .select({ sectionId: enrollments.sectionId, studentId: students.id, studentNo: students.studentNo, name: students.name })
        .from(enrollments)
        .innerJoin(students, eq(students.id, enrollments.studentId))
        .where(inArray(enrollments.sectionId, secIds))
        .orderBy(asc(enrollments.sort), asc(students.name))
    : [];
  const rated = secIds.length ? await db.select().from(ratings).where(inArray(ratings.sectionId, secIds)) : [];
  const value = new Map(rated.map((r) => [`${r.sectionId}:${r.studentId}:${r.piId}`, r.value]));
  const faculty = secIds.length
    ? await db.select({ id: sections.id, name: users.name }).from(sections).innerJoin(users, eq(users.id, sections.facultyId)).where(inArray(sections.id, secIds))
    : [];
  const piById = new Map(p.pis.map((x) => [x.id, x]));

  return {
    program: { code: program.code, name: program.name, department: program.department },
    term: termLabel(p.term),
    so: { number: p.so.number, statement: p.so.statement },
    targetPct: p.plan.targetPct,
    expectedMeanPct: p.plan.expectedMeanPct,
    targetSource: p.plan.targetSource,
    signatories: p.plan.signatories,
    sources: p.sources.map((s) => {
      const inc = s.sections.filter((x) => x.included);
      return {
        label: s.label || `${s.course.title} (${s.course.code})`,
        courseId: s.course.id,
        courseCode: s.course.code,
        courseTitle: s.course.title,
        level: s.level,
        x: s.x,
        pis: s.pis.map((sp) => ({ id: sp.piId, code: piById.get(sp.piId)?.code ?? null, statement: piById.get(sp.piId)?.statement ?? "", weight: sp.weight })),
        sections: inc.map((x) => ({
          name: x.name,
          faculty: faculty.find((f) => f.id === x.id)?.name ?? null,
          submitted: x.submitted,
          size: roster.filter((r) => r.sectionId === x.id).length,
        })),
        excluded: s.sections.filter((x) => !x.included).map((x) => ({ name: x.name, reason: x.excludedReason })),
        students: inc.flatMap((x) =>
          roster
            .filter((r) => r.sectionId === x.id)
            .map((r) => ({
              studentNo: r.studentNo,
              name: r.name,
              section: x.name,
              ratings: s.pis.map((sp) => value.get(`${x.id}:${r.studentId}:${sp.piId}`) ?? null),
            })),
        ),
      };
    }),
  };
}

export const toInputs = (d: SoData): SourceInput[] =>
  d.sources.map((s) => ({ label: s.label, X: s.x, weights: s.pis.map((p) => p.weight), classSize: s.students.length, ratings: s.students.map((x) => x.ratings) }));

export const computeSo = (d: SoData) => soResult(toInputs(d), { targetPct: d.targetPct, expectedMeanPct: d.expectedMeanPct });

/**
 * Changes to anything the result or its report shows (ratings, names, X, W, sections, target) change the hash.
 * Submission status does not: reopening and resubmitting unchanged ratings leaves a snapshot current.
 */
export const hashSoData = (d: SoData) =>
  createHash("sha256")
    .update(JSON.stringify({ ...d, sources: d.sources.map((s) => ({ ...s, sections: s.sections.map((x) => ({ ...x, submitted: undefined })) })) }))
    .digest("hex");

export async function saveSnapshot(db: DB, actorId: string, programId: number, planId: number) {
  const data = await loadSoData(db, programId, planId);
  if (!data) return null;
  const [row] = await db.insert(soSnapshots).values({ planId, createdBy: actorId, hash: hashSoData(data), data }).returning({ id: soSnapshots.id });
  // Counts only: the audit log is readable by the Admin.
  await writeAudit(db, { actorId, action: "results.snapshot", entity: "so_plan", entityId: String(planId), meta: { snapshot: row.id } });
  return row.id;
}

export async function listSnapshots(db: DB, planId: number) {
  return db
    .select({ id: soSnapshots.id, createdAt: soSnapshots.createdAt, hash: soSnapshots.hash, by: users.name })
    .from(soSnapshots)
    .leftJoin(users, eq(users.id, soSnapshots.createdBy))
    .where(eq(soSnapshots.planId, planId))
    .orderBy(desc(soSnapshots.id));
}

export async function getSnapshot(db: DB, planId: number, id: number) {
  const s = await db.query.soSnapshots.findFirst({ where: and(eq(soSnapshots.planId, planId), eq(soSnapshots.id, id)) });
  return s ? { ...s, data: s.data as SoData } : null;
}

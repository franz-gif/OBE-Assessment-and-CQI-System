import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "@/db";
import {
  courses,
  curriculumMap,
  performanceIndicators,
  planSourcePis,
  planSources,
  planSourceSections,
  sections,
  soPlans,
  studentOutcomes,
  terms,
  type Signatory,
} from "@/db/schema";
import { parseFraction, sumsToOne } from "@/lib/scale";
import { writeAudit } from "./audit";
import type { Result } from "./users";

const firstError = (e: z.ZodError) => e.issues[0]?.message ?? "Invalid input.";

// The 2nd Sem 2025-2026 reports (the standard layout chosen in Step 0). Names are filled in per term.
export const DEFAULT_SIGNATORIES: Signatory[] = [
  { label: "Prepared by:", name: "", title: "SO Committee Chair" },
  { label: "Reviewed by:", name: "", title: "Program Chair" },
  { label: "Approved by:", name: "", title: "Dean" },
];

/** The SOs of a program with their plan for the term (if any) and its number of sources. */
export async function planOverview(db: DB, programId: number, termId: number) {
  const sos = await db.select().from(studentOutcomes).where(eq(studentOutcomes.programId, programId)).orderBy(asc(studentOutcomes.number));
  const plans = sos.length
    ? await db.select().from(soPlans).where(and(eq(soPlans.termId, termId), inArray(soPlans.soId, sos.map((s) => s.id))))
    : [];
  const srcs = plans.length
    ? await db
        .select({ id: planSources.id, planId: planSources.planId, courseId: planSources.courseId, code: courses.code })
        .from(planSources)
        .innerJoin(courses, eq(courses.id, planSources.courseId))
        .where(inArray(planSources.planId, plans.map((p) => p.id)))
        .orderBy(asc(planSources.sort))
    : [];
  const termSections = srcs.length
    ? await db.select({ id: sections.id, courseId: sections.courseId, submittedAt: sections.submittedAt }).from(sections).where(eq(sections.termId, termId))
    : [];
  const excluded = srcs.length
    ? await db.select().from(planSourceSections).where(and(inArray(planSourceSections.sourceId, srcs.map((s) => s.id)), eq(planSourceSections.included, false)))
    : [];
  return sos.map((so) => {
    const plan = plans.find((p) => p.soId === so.id);
    const mine = plan ? srcs.filter((s) => s.planId === plan.id) : [];
    // Submission status: the included sections of all sources (a section counted once).
    const included = new Map<number, boolean>();
    for (const s of mine)
      for (const sec of termSections.filter((x) => x.courseId === s.courseId))
        if (!excluded.some((e) => e.sourceId === s.id && e.sectionId === sec.id)) included.set(sec.id, !!sec.submittedAt);
    return { so, plan, sources: mine.map((s) => s.code), sections: included.size, submitted: [...included.values()].filter(Boolean).length };
  });
}

/** Loads a plan and checks it belongs to programId (null otherwise). */
async function planIn(db: DB, programId: number, planId: number) {
  if (!Number.isSafeInteger(planId)) return null;
  const [row] = await db
    .select({ plan: soPlans, so: studentOutcomes })
    .from(soPlans)
    .innerJoin(studentOutcomes, eq(studentOutcomes.id, soPlans.soId))
    .where(and(eq(soPlans.id, planId), eq(studentOutcomes.programId, programId)));
  return row ?? null;
}

/** The program a plan belongs to (through its SO), for access checks. */
export async function planProgramId(db: DB, planId: number) {
  if (!Number.isSafeInteger(planId)) return null;
  const [row] = await db
    .select({ programId: studentOutcomes.programId })
    .from(soPlans)
    .innerJoin(studentOutcomes, eq(studentOutcomes.id, soPlans.soId))
    .where(eq(soPlans.id, planId));
  return row?.programId ?? null;
}

export async function createPlan(db: DB, actorId: string, programId: number, termId: number, soId: number): Promise<Result<{ id: number }>> {
  const so = await db.query.studentOutcomes.findFirst({ where: and(eq(studentOutcomes.id, soId), eq(studentOutcomes.programId, programId)) });
  if (!so) return { ok: false, error: "Student outcome not found." };
  if (!(await db.query.terms.findFirst({ where: eq(terms.id, termId) }))) return { ok: false, error: "Term not found." };
  if (await db.query.soPlans.findFirst({ where: and(eq(soPlans.termId, termId), eq(soPlans.soId, soId)) }))
    return { ok: false, error: `SO ${so.number} already has a plan for this term.` };
  // Start from another plan of the same program and term (signatories, targets), so they are typed once.
  const sibling = (await planOverview(db, programId, termId)).find((o) => o.plan)?.plan;
  const [row] = await db
    .insert(soPlans)
    .values({
      termId,
      soId,
      targetPct: sibling?.targetPct ?? 80,
      expectedMeanPct: sibling?.expectedMeanPct ?? 80,
      targetSource: sibling?.targetSource ?? "",
      signatories: sibling?.signatories ?? DEFAULT_SIGNATORIES,
    })
    .returning({ id: soPlans.id });
  await writeAudit(db, { actorId, action: "plan.create", entity: "so_plan", entityId: String(row.id), meta: { termId, soId } });
  return { ok: true, value: { id: row.id } };
}

/** Everything the plan page shows. programId is checked: plans of other programs are not returned. */
export async function getPlan(db: DB, programId: number, planId: number) {
  const base = await planIn(db, programId, planId);
  if (!base) return null;
  const { plan, so } = base;
  const term = (await db.query.terms.findFirst({ where: eq(terms.id, plan.termId) }))!;
  const pis = await db.select().from(performanceIndicators).where(eq(performanceIndicators.soId, so.id)).orderBy(asc(performanceIndicators.sort), asc(performanceIndicators.id));
  const srcRows = await db
    .select({ source: planSources, course: courses })
    .from(planSources)
    .innerJoin(courses, eq(courses.id, planSources.courseId))
    .where(eq(planSources.planId, planId))
    .orderBy(asc(planSources.sort), asc(planSources.id));
  const ids = srcRows.map((r) => r.source.id);
  const secRows = ids.length ? await db.select().from(planSourceSections).where(inArray(planSourceSections.sourceId, ids)) : [];
  const piRows = ids.length ? await db.select().from(planSourcePis).where(inArray(planSourcePis.sourceId, ids)) : [];
  const levels = await db.select().from(curriculumMap).where(eq(curriculumMap.soId, so.id));
  const termSections = await db
    .select({ id: sections.id, name: sections.name, courseId: sections.courseId, submitted: sections.submittedAt })
    .from(sections)
    .where(eq(sections.termId, plan.termId))
    .orderBy(asc(sections.name));

  const sources = srcRows.map(({ source, course }) => ({
    ...source,
    course,
    level: levels.find((l) => l.courseId === course.id)?.level ?? null,
    // Every section of the course this term, with its inclusion (new sections count as included).
    sections: termSections
      .filter((s) => s.courseId === course.id)
      .map((s) => {
        const row = secRows.find((r) => r.sourceId === source.id && r.sectionId === s.id);
        return { ...s, submitted: !!s.submitted, included: row?.included ?? true, excludedReason: row?.excludedReason ?? "" };
      }),
    pis: piRows.filter((p) => p.sourceId === source.id).sort((a, b) => a.sort - b.sort),
  }));
  // Courses that can be added: this program's courses, mapped to the SO first (D, then E, then I).
  const rank = { D: 0, E: 1, I: 2 } as const;
  const programCourses = await db.select().from(courses).where(eq(courses.programId, so.programId)).orderBy(asc(courses.sort));
  const candidates = programCourses
    .map((c) => ({ ...c, level: levels.find((l) => l.courseId === c.id)?.level ?? null }))
    .sort((a, b) => (a.level ? rank[a.level] : 3) - (b.level ? rank[b.level] : 3));

  const warnings: string[] = [];
  if (sources.length && !sumsToOne(sources.map((s) => s.x))) warnings.push("The levels of importance (X) do not add up to 1.");
  for (const s of sources) {
    const label = s.label || s.course.code;
    if (!s.pis.length) warnings.push(`${label}: no performance indicators chosen.`);
    else if (!sumsToOne(s.pis.map((p) => p.weight))) warnings.push(`${label}: the PI weights (W) do not add up to 1.`);
    if (!s.sections.length) warnings.push(`${label}: no sections of this course in ${term.semester}, SY ${term.schoolYear} yet.`);
    if (s.sections.some((x) => !x.included && !x.excludedReason.trim())) warnings.push(`${label}: give the reason for each excluded section.`);
  }
  return { plan, so, term, pis, sources, candidates, warnings };
}

export type Plan = NonNullable<Awaited<ReturnType<typeof getPlan>>>;

const pct = z.coerce.number().min(1, "Percentages must be between 1 and 100.").max(100, "Percentages must be between 1 and 100.");
export const planSettingsInput = z.object({
  targetPct: pct,
  expectedMeanPct: pct,
  targetSource: z.string().trim().max(200),
  signatories: z
    .array(z.object({ label: z.string().trim().max(40), name: z.string().trim().max(120), title: z.string().trim().max(160) }))
    .max(6)
    .transform((rows) => rows.filter((r) => r.label || r.name || r.title)),
});

export async function savePlanSettings(db: DB, actorId: string, programId: number, planId: number, raw: unknown): Promise<Result> {
  const p = planSettingsInput.safeParse(raw);
  if (!p.success) return { ok: false, error: firstError(p.error) };
  if (!(await planIn(db, programId, planId))) return { ok: false, error: "Plan not found." };
  await db.update(soPlans).set(p.data).where(eq(soPlans.id, planId));
  await writeAudit(db, { actorId, action: "plan.update", entity: "so_plan", entityId: String(planId), meta: p.data });
  return { ok: true, value: undefined };
}

const equalSplit = (n: number) => (n ? 1 / n : 1);

/**
 * Adds a course as a source: all its sections this term, the SO's active PIs with equal weights.
 * When the existing sources share X equally, X is re-split equally (0.5 + 0.5 → 1/3 each); otherwise the new
 * source gets 1/(n+1) and the page warns that X does not add up to 1.
 */
export async function addSource(db: DB, actorId: string, programId: number, planId: number, courseId: number): Promise<Result<{ id: number }>> {
  const base = await planIn(db, programId, planId);
  if (!base) return { ok: false, error: "Plan not found." };
  const course = await db.query.courses.findFirst({ where: and(eq(courses.id, courseId), eq(courses.programId, programId)) });
  if (!course) return { ok: false, error: "Course not found in this program." };
  const pis = (
    await db.select().from(performanceIndicators).where(eq(performanceIndicators.soId, base.so.id)).orderBy(asc(performanceIndicators.sort), asc(performanceIndicators.id))
  ).filter((p) => p.active);
  if (!pis.length) return { ok: false, error: `SO ${base.so.number} has no active performance indicators. Add them under Outcomes & PIs first.` };
  const existing = await db.select().from(planSources).where(eq(planSources.planId, planId));
  const equal = existing.every((s) => Math.abs(s.x - equalSplit(existing.length)) < 1e-9);
  const x = equalSplit(existing.length + 1);

  const id = await db.transaction(async (tx) => {
    if (equal && existing.length) await tx.update(planSources).set({ x }).where(eq(planSources.planId, planId));
    const [row] = await tx.insert(planSources).values({ planId, courseId, x, sort: existing.length }).returning({ id: planSources.id });
    await tx.insert(planSourcePis).values(pis.map((p, i) => ({ sourceId: row.id, piId: p.id, weight: 1 / pis.length, sort: i })));
    return row.id;
  });
  await writeAudit(db, { actorId, action: "plan.source_add", entity: "so_plan", entityId: String(planId), meta: { courseId, sourceId: id } });
  return { ok: true, value: { id } };
}

async function sourceIn(db: DB, programId: number, sourceId: number) {
  if (!Number.isSafeInteger(sourceId)) return null;
  const src = await db.query.planSources.findFirst({ where: eq(planSources.id, sourceId) });
  if (!src) return null;
  const base = await planIn(db, programId, src.planId);
  return base ? { src, ...base } : null;
}

const fraction = (what: string) =>
  z.string().transform((s, ctx) => {
    const v = parseFraction(s);
    if (v === null) {
      ctx.addIssue({ code: "custom", message: `${what} must be a number above 0 and at most 1, such as 0.5, 25% or 1/3.` });
      return z.NEVER;
    }
    return v;
  });

export const sourceInput = z.object({
  label: z.string().trim().max(120),
  x: fraction("Level of importance (X)"),
  sections: z.array(z.object({ sectionId: z.number().int(), included: z.boolean(), excludedReason: z.string().trim().max(300) })),
  pis: z.array(z.object({ piId: z.number().int(), included: z.boolean(), weight: z.string() })),
});

/** Saves one source: label, X, which sections count (with reasons), and its PI set with weights W. */
export async function saveSource(db: DB, actorId: string, programId: number, sourceId: number, raw: unknown): Promise<Result> {
  const p = sourceInput.safeParse(raw);
  if (!p.success) return { ok: false, error: firstError(p.error) };
  const found = await sourceIn(db, programId, sourceId);
  if (!found) return { ok: false, error: "Source not found." };
  const { src, plan, so } = found;

  const validSections = new Set(
    (await db.select({ id: sections.id }).from(sections).where(and(eq(sections.termId, plan.termId), eq(sections.courseId, src.courseId)))).map((s) => s.id),
  );
  if (p.data.sections.some((s) => !validSections.has(s.sectionId))) return { ok: false, error: "A section does not belong to this course and term." };
  const validPis = new Set((await db.select({ id: performanceIndicators.id }).from(performanceIndicators).where(eq(performanceIndicators.soId, so.id))).map((x) => x.id));
  const chosen = p.data.pis.filter((x) => x.included);
  if (chosen.some((x) => !validPis.has(x.piId))) return { ok: false, error: "A performance indicator does not belong to this SO." };
  if (!chosen.length) return { ok: false, error: "Choose at least one performance indicator." };
  const weights: { piId: number; weight: number }[] = [];
  for (const c of chosen) {
    const w = parseFraction(c.weight);
    if (w === null) return { ok: false, error: "Each weight (W) must be a number above 0 and at most 1, such as 0.25 or 1/3." };
    weights.push({ piId: c.piId, weight: w });
  }

  await db.transaction(async (tx) => {
    await tx.update(planSources).set({ label: p.data.label, x: p.data.x }).where(eq(planSources.id, sourceId));
    await tx.delete(planSourceSections).where(eq(planSourceSections.sourceId, sourceId));
    if (p.data.sections.length)
      await tx.insert(planSourceSections).values(p.data.sections.map((s) => ({ sourceId, ...s, excludedReason: s.included ? "" : s.excludedReason })));
    await tx.delete(planSourcePis).where(eq(planSourcePis.sourceId, sourceId));
    await tx.insert(planSourcePis).values(weights.map((w, i) => ({ sourceId, ...w, sort: i })));
  });
  await writeAudit(db, { actorId, action: "plan.source_update", entity: "so_plan", entityId: String(plan.id), meta: { sourceId, x: p.data.x, sections: p.data.sections, pis: weights } });
  return { ok: true, value: undefined };
}

export async function removeSource(db: DB, actorId: string, programId: number, sourceId: number): Promise<Result> {
  const found = await sourceIn(db, programId, sourceId);
  if (!found) return { ok: false, error: "Source not found." };
  const rest = (await db.select().from(planSources).where(eq(planSources.planId, found.plan.id))).filter((s) => s.id !== sourceId);
  const equal = [...rest, found.src].every((s) => Math.abs(s.x - equalSplit(rest.length + 1)) < 1e-9);
  await db.transaction(async (tx) => {
    await tx.delete(planSources).where(eq(planSources.id, sourceId));
    if (equal && rest.length) await tx.update(planSources).set({ x: equalSplit(rest.length) }).where(eq(planSources.planId, found.plan.id));
  });
  await writeAudit(db, { actorId, action: "plan.source_remove", entity: "so_plan", entityId: String(found.plan.id), meta: { sourceId, courseId: found.src.courseId } });
  return { ok: true, value: undefined };
}

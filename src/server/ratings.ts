import ExcelJS from "exceljs";
import { and, asc, eq } from "drizzle-orm";
import type { DB } from "@/db";
import { performanceIndicators, planSourcePis, planSources, planSourceSections, ratings, sections, soPlans, studentOutcomes } from "@/db/schema";
import { parseRating, RATING_DECIMALS, SCALE_MAX } from "@/lib/scale";
import { writeAudit } from "./audit";
import type { Result } from "./users";

type SectionRef = { id: number; termId: number; courseId: number };
export type SectionPi = { id: number; code: string | null; statement: string; soNumber: number; label: string };

/**
 * The PIs a section is rated on: those of every SO plan source of its course in its term that does not exclude
 * the section. Ordered by SO, then the plan's PI order. label: "SO 2 · 2.1.a" (or "SO 1 · P1" without a code).
 */
export async function sectionPis(db: DB, s: SectionRef): Promise<SectionPi[]> {
  const rows = await db
    .select({ pi: performanceIndicators, soNumber: studentOutcomes.number, sort: planSourcePis.sort, sourceId: planSources.id })
    .from(planSources)
    .innerJoin(soPlans, eq(soPlans.id, planSources.planId))
    .innerJoin(studentOutcomes, eq(studentOutcomes.id, soPlans.soId))
    .innerJoin(planSourcePis, eq(planSourcePis.sourceId, planSources.id))
    .innerJoin(performanceIndicators, eq(performanceIndicators.id, planSourcePis.piId))
    .where(and(eq(soPlans.termId, s.termId), eq(planSources.courseId, s.courseId)))
    .orderBy(asc(studentOutcomes.number), asc(planSourcePis.sort));
  const excluded = new Set(
    (await db.select().from(planSourceSections).where(and(eq(planSourceSections.sectionId, s.id), eq(planSourceSections.included, false)))).map((r) => r.sourceId),
  );
  const out: SectionPi[] = [];
  for (const r of rows) {
    if (excluded.has(r.sourceId) || out.some((p) => p.id === r.pi.id)) continue;
    const k = out.filter((p) => p.soNumber === r.soNumber).length + 1;
    out.push({ id: r.pi.id, code: r.pi.code, statement: r.pi.statement, soNumber: r.soNumber, label: `SO ${r.soNumber} · ${r.pi.code ?? `P${k}`}` });
  }
  return out;
}

export async function getRatings(db: DB, sectionId: number) {
  return db.select({ studentId: ratings.studentId, piId: ratings.piId, value: ratings.value }).from(ratings).where(eq(ratings.sectionId, sectionId));
}

/**
 * Saves typed or imported ratings. Every cell is checked (student in the class list, PI rated in this section,
 * 1-6); nothing is saved if one is wrong. "" clears a rating. Only real changes are written.
 * The audit entry holds counts only: the audit log is readable by the Admin, who must not see ratings.
 */
export async function saveRatings(
  db: DB,
  actorId: string,
  section: SectionRef & { submittedAt: Date | null },
  rosterIds: number[],
  cells: { studentId: number; piId: number; raw: string }[],
): Promise<Result<{ changed: number }>> {
  if (section.submittedAt) return { ok: false, error: "The ratings were submitted. Reopen the section to change them." };
  const pis = new Set((await sectionPis(db, section)).map((p) => p.id));
  const roster = new Set(rosterIds);
  const parsed: { studentId: number; piId: number; value: number | null }[] = [];
  for (const c of cells) {
    if (!roster.has(c.studentId) || !pis.has(c.piId)) return { ok: false, error: "A rating does not belong to this section's class list or indicators." };
    const r = parseRating(String(c.raw ?? ""));
    if ("error" in r) return { ok: false, error: r.error };
    parsed.push({ studentId: c.studentId, piId: c.piId, value: r.value });
  }
  const key = (s: number, p: number) => `${s}:${p}`;
  const now = new Map((await getRatings(db, section.id)).map((r) => [key(r.studentId, r.piId), r.value]));
  const changes = parsed.filter((c) => (now.get(key(c.studentId, c.piId)) ?? null) !== c.value);
  if (!changes.length) return { ok: true, value: { changed: 0 } };
  await db.transaction(async (tx) => {
    for (const c of changes) {
      const where = and(eq(ratings.sectionId, section.id), eq(ratings.studentId, c.studentId), eq(ratings.piId, c.piId));
      if (c.value === null) await tx.delete(ratings).where(where);
      else
        await tx
          .insert(ratings)
          .values({ sectionId: section.id, studentId: c.studentId, piId: c.piId, value: c.value, updatedBy: actorId })
          .onConflictDoUpdate({ target: [ratings.sectionId, ratings.studentId, ratings.piId], set: { value: c.value, updatedAt: new Date(), updatedBy: actorId } });
    }
  });
  const cleared = changes.filter((c) => c.value === null).length;
  await writeAudit(db, { actorId, action: "ratings.update", entity: "section", entityId: String(section.id), meta: { set: changes.length - cleared, cleared } });
  return { ok: true, value: { changed: changes.length } };
}

export async function setSubmitted(db: DB, actorId: string, sectionId: number, submit: boolean): Promise<Result> {
  await db
    .update(sections)
    .set(submit ? { submittedAt: new Date(), submittedBy: actorId } : { submittedAt: null, submittedBy: null })
    .where(eq(sections.id, sectionId));
  await writeAudit(db, { actorId, action: submit ? "ratings.submit" : "ratings.reopen", entity: "section", entityId: String(sectionId) });
  return { ok: true, value: undefined };
}

// ---- Upload: header detection, column mapping, validation report ----

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const headerText = (p: SectionPi) => `${p.label}: ${p.statement}`;

/** Finds the PI column for each PI: our own sheet's header, else the PI code, else the statement. -1 = not found. */
export function autoMap(head: string[], pis: SectionPi[]): Record<number, number> {
  const h = head.map((x) => norm(String(x ?? "")));
  const map: Record<number, number> = {};
  for (const p of pis) {
    const tries = [norm(headerText(p)), p.code ? norm(p.code) : "", norm(p.statement)].filter(Boolean);
    map[p.id] = h.findIndex((x) => tries.some((t) => x === t || (t.length > 3 && x.startsWith(t))));
  }
  return map;
}

export type RatingReport = {
  cells: { studentId: number; piId: number; raw: string }[];
  blanks: number;
  errors: string[];
  notInFile: number;
};

/** Checks every data row: unknown and duplicate student numbers, values outside 1-6. Blank cells are left as they are. */
export function validateRatingRows(
  rows: string[][],
  noCol: number,
  mapping: Record<number, number>,
  roster: { id: number; studentNo: string }[],
  pis: SectionPi[],
  firstLine: number,
): RatingReport {
  const byNo = new Map(roster.map((r) => [r.studentNo.replace(/\s/g, ""), r.id]));
  const seen = new Set<number>();
  const report: RatingReport = { cells: [], blanks: 0, errors: [], notInFile: 0 };
  rows.forEach((row, i) => {
    const line = firstLine + i;
    const no = String(row[noCol] ?? "").replace(/\s/g, "");
    const mapped = pis.filter((p) => mapping[p.id] >= 0);
    if (!no) {
      if (mapped.some((p) => String(row[mapping[p.id]] ?? "").trim())) report.errors.push(`Row ${line}: ratings without a student number.`);
      return;
    }
    const id = byNo.get(no);
    if (id === undefined) return void report.errors.push(`Row ${line}: student number ${no} is not in this section's class list.`);
    if (seen.has(id)) return void report.errors.push(`Row ${line}: student number ${no} appears twice; the second row was skipped.`);
    seen.add(id);
    for (const p of mapped) {
      const raw = String(row[mapping[p.id]] ?? "").trim();
      const r = parseRating(raw);
      if ("error" in r) report.errors.push(`Row ${line}, ${p.label}: ${r.error}`);
      else if (r.value === null) report.blanks++;
      else report.cells.push({ studentId: id, piId: p.id, raw });
    }
  });
  report.notInFile = roster.filter((r) => !seen.has(r.id)).length;
  return report;
}

// ---- Offline rating sheet ----

/** An .xlsx pre-filled with the class list and one column per PI (with 1-6 validation), to fill and upload back. */
export async function buildRatingSheet(
  title: string,
  roster: { id: number; studentNo: string; name: string }[],
  pis: SectionPi[],
  current: { studentId: number; piId: number; value: number }[],
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Ratings");
  ws.addRow([title]).font = { bold: true };
  ws.addRow([`Ratings ${1}-${SCALE_MAX}${RATING_DECIMALS ? `, at most ${RATING_DECIMALS} decimal${RATING_DECIMALS === 1 ? "" : "s"}` : ""}. Leave a cell blank if the student was not rated. Do not change the Student No. column.`]);
  ws.addRow([]);
  const head = ws.addRow(["No.", "Student No.", "Name", ...pis.map(headerText)]);
  head.font = { bold: true };
  head.alignment = { wrapText: true, vertical: "top" };
  const val = new Map(current.map((r) => [`${r.studentId}:${r.piId}`, r.value]));
  roster.forEach((s, i) => ws.addRow([i + 1, s.studentNo, s.name, ...pis.map((p) => val.get(`${s.id}:${p.id}`) ?? null)]));
  ws.columns = [{ width: 5 }, { width: 16 }, { width: 34 }, ...pis.map(() => ({ width: 22 }))];
  ws.views = [{ state: "frozen", xSplit: 3, ySplit: 4 }];
  for (let r = 5; r < 5 + roster.length; r++)
    for (let c = 4; c < 4 + pis.length; c++)
      ws.getCell(r, c).dataValidation = {
        type: "decimal",
        operator: "between",
        formulae: [1, SCALE_MAX],
        allowBlank: true,
        showErrorMessage: true,
        error: `Enter a rating from 1 to ${SCALE_MAX}.`,
      };
  return Buffer.from(await wb.xlsx.writeBuffer());
}

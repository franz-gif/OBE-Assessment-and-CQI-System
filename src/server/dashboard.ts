import { and, eq, inArray } from "drizzle-orm";
import type { DB } from "@/db";
import { cqiItems, soPlans, studentOutcomes } from "@/db/schema";
import { Q } from "@/lib/attainment";
import { taughtCourses } from "./cqi";
import { getRatings, sectionPis } from "./ratings";
import { computeSo, loadSoData } from "./results";
import { getSection, listSections } from "./sections";
import { listTerms, termLabel, type Term } from "./terms";

// The dashboard (MASTER_PROMPT Step 9): results pool student ratings, so every function here is called only for
// users who pass canSeeProgramResults, except overdueCqi, which the caller filters for faculty.

/** Degree of attainment per SO and term (the last `last` terms, oldest first), and each PI's % satisfactory. */
export async function attainmentHistory(db: DB, programId: number, last = 6) {
  const terms = (await listTerms(db)).slice(0, last).reverse();
  const sos = await db.select().from(studentOutcomes).where(eq(studentOutcomes.programId, programId)).orderBy(studentOutcomes.number);
  const plans = sos.length && terms.length
    ? await db.select().from(soPlans).where(and(inArray(soPlans.soId, sos.map((s) => s.id)), inArray(soPlans.termId, terms.map((t) => t.id))))
    : [];
  const cells = new Map<string, { planId: number; doa: Q | null; attained: boolean | null; target: Q }>();
  // PI trend: P and n pooled over the sources that use the PI in that term.
  const pis = new Map<number, Map<number, { label: string; statement: string; byTerm: Map<number, { P: number; n: number }> }>>();
  for (const p of plans) {
    const d = await loadSoData(db, programId, p.id);
    if (!d?.sources.length) continue;
    const r = computeSo(d);
    cells.set(`${p.soId}:${p.termId}`, { planId: p.id, doa: r.doa, attained: r.attained, target: r.target });
    const soPis = pis.get(p.soId) ?? new Map();
    pis.set(p.soId, soPis);
    d.sources.forEach((s, i) =>
      s.pis.forEach((pi, j) => {
        const e = soPis.get(pi.id) ?? { label: pi.code ? `PI ${pi.code}` : `PI #${soPis.size + 1}`, statement: pi.statement, byTerm: new Map() };
        soPis.set(pi.id, e);
        const cur = e.byTerm.get(p.termId) ?? { P: 0, n: 0 };
        e.byTerm.set(p.termId, { P: cur.P + r.sources[i].pis[j].P, n: cur.n + r.sources[i].pis[j].n });
      }),
    );
  }
  return {
    terms: terms.map((t) => ({ id: t.id, label: termLabel(t), short: shortTerm(t) })),
    rows: sos.map((so) => ({
      so,
      cells: terms.map((t) => cells.get(`${so.id}:${t.id}`) ?? null),
      pis: [...(pis.get(so.id)?.values() ?? [])]
        .map((e) => ({
          label: e.label,
          statement: e.statement,
          values: terms.map((t) => {
            const x = e.byTerm.get(t.id);
            return x && x.n ? new Q(BigInt(x.P) * 100n, BigInt(x.n)) : null;
          }),
        }))
        .filter((e) => e.values.some((v) => v)),
    })),
  };
}

const shortTerm = (t: Pick<Term, "semester" | "schoolYear">) => `${t.semester.replace(/ Semester/, " Sem").replace("Summer", "Sum")} ${t.schoolYear.replace(/^20(\d\d)-20(\d\d)$/, "$1–$2")}`;

/** Sections of a term that have something to rate, with rated cells and submission. */
export async function submissionStatus(db: DB, programId: number, termId: number) {
  const out = [];
  for (const s of await listSections(db, programId, termId)) {
    const sec = (await getSection(db, s.id))!;
    const pis = await sectionPis(db, sec);
    if (!pis.length) continue;
    const rated = (await getRatings(db, s.id)).length;
    out.push({ ...s, cells: s.size * pis.length, rated, submitted: !!sec.submittedAt });
  }
  return out;
}

/**
 * CQI items still to be implemented after their target term: the term after the item's term (the default
 * "Implementation Target Date") has passed, i.e. the current term is later. Disapproved and deferred items are not due.
 */
export async function overdueCqi(db: DB, programIds: number[], current: Term | null, facultyId?: string) {
  if (!current || !programIds.length) return [];
  const order = (await listTerms(db)).reverse().map((t) => t.id); // oldest first
  const now = order.indexOf(current.id);
  const open = await db
    .select()
    .from(cqiItems)
    .where(and(inArray(cqiItems.programId, programIds), inArray(cqiItems.status, ["prepared", "endorsed", "recommended", "approved"])));
  const due = open.filter((i) => i.recommendedAction !== "disapproval" && i.recommendedAction !== "deferment" && order.indexOf(i.termId) + 1 < now);
  if (!facultyId) return due;
  const mine = [];
  for (const i of due) if (i.courseId !== null && (await taughtCourses(db, facultyId, i.termId)).has(i.courseId)) mine.push(i);
  return mine;
}


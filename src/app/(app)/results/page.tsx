import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/db";
import { planOverview } from "@/server/plans";
import { pickProgram } from "@/server/programs";
import { computeSo, loadSoData } from "@/server/results";
import { pickTerm, termLabel } from "@/server/terms";
import { requirePermission } from "@/lib/session";
import { canSeeProgramResults } from "@/lib/roles";
import { fmt2, fmtX, pct } from "@/lib/attainment";
import { NoTerms, ProgramTabs, TermPicker } from "@/components/program-tabs";
import { Badge, buttonClass, Card, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "SO results" };

export default async function ResultsPage({ searchParams }: PageProps<"/results">) {
  const user = await requirePermission("results.view");
  const db = getDb();
  const sp = await searchParams;
  const picked = await pickProgram(db, sp.program, user.programIds);
  const all = picked.all.filter((p) => canSeeProgramResults(user, p.id));
  const program = all.find((p) => p.id === picked.program?.id) ?? all[0];
  if (!program)
    return <p className="rounded-lg border border-neutral-200 bg-white p-5 text-sm text-neutral-500">You are not assigned to a program. Ask the Admin.</p>;
  const { all: terms, term } = await pickTerm(db, sp.term);
  if (!term) return <NoTerms canAdd={false} />;
  const rows = await planOverview(db, program.id, term.id);
  const results = await Promise.all(
    rows.map(async (r) => {
      const d = r.plan ? await loadSoData(db, program.id, r.plan.id) : null;
      return d && d.sources.length ? computeSo(d) : null;
    }),
  );

  return (
    <>
      <ProgramTabs programs={all} current={program.id} path="/results" query={`&term=${term.id}`} />
      <TermPicker terms={terms.map((t) => ({ id: t.id, label: termLabel(t) }))} current={term.id} path="/results" programCode={program.code} />
      <PageHeader
        title={`${program.code} SO results`}
        description={`${termLabel(term)}. Computed from the ratings entered so far, live. Save a snapshot on an SO's page to freeze it for the report.`}
      />
      {rows.some((x) => x.plan) && (
        <a href={`/results/zip?program=${encodeURIComponent(program.code)}&term=${term.id}`} className={buttonClass("secondary", "mb-4")}>
          Download all SO reports (.zip)
        </a>
      )}
      <div className="space-y-3">
        {rows.map(({ so, plan, sections, submitted }, i) => {
          const r = results[i];
          return (
            <Card key={so.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <Badge tone="accent">SO {so.number}</Badge>
                    {r?.doa ? (
                      <>
                        <span className="text-sm font-semibold tabular-nums">{pct(r.doa)}</span>
                        <Badge tone={r.attained ? "neutral" : "muted"}>{r.attained ? "ATTAINED" : "NOT ATTAINED"}</Badge>
                        <span className="text-xs text-neutral-500">
                          target {fmtX(r.target)}% · mean {fmt2(r.combinedMean)} ({pct(r.combinedMeanPct)})
                          {r.belowExpected.length > 0 && ` · ${r.belowExpected.length} source${r.belowExpected.length > 1 ? "s" : ""} below the expected mean`}
                        </span>
                      </>
                    ) : (
                      <span className="text-xs text-neutral-500">{plan ? "No ratings yet" : "Not planned"}</span>
                    )}
                  </div>
                  <p className="text-sm">{so.statement}</p>
                  {plan && sections > 0 && (
                    <p className="mt-1 text-xs text-neutral-500">
                      Ratings submitted for {submitted} of {sections} sections{submitted < sections ? " (the result may still change)" : ""}.
                    </p>
                  )}
                </div>
                {plan && (
                  <Link href={`/results/${plan.id}`} className="text-sm underline underline-offset-2">Details</Link>
                )}
              </div>
            </Card>
          );
        })}
      </div>
    </>
  );
}

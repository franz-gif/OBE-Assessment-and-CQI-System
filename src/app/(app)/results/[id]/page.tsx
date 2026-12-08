import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { getDb } from "@/db";
import { planProgramId } from "@/server/plans";
import { computeSo, getSnapshot, hashSoData, listSnapshots, loadSoData, type SoData } from "@/server/results";
import { requirePermission } from "@/lib/session";
import { canInProgram, canSeeProgramResults } from "@/lib/roles";
import { fmt2, fmtX, pct, piStats, type PiStats } from "@/lib/attainment";
import { Badge, Button, buttonClass, Card, PageHeader } from "@/components/ui";
import { saveSnapshotAction } from "../actions";

export const metadata: Metadata = { title: "SO result" };

const LEVEL = { I: "Introductory (I)", E: "Enabling (E)", D: "Demonstrative (D)" } as const;
const piName = (p: { code: string | null }, j: number) => p.code ?? `P${j + 1}`;

export default async function ResultPage({ params, searchParams }: PageProps<"/results/[id]">) {
  const user = await requirePermission("results.view");
  const db = getDb();
  const planId = Number((await params).id);
  const programId = await planProgramId(db, planId);
  if (programId === null || !canSeeProgramResults(user, programId)) notFound();
  const snapId = Number((await searchParams).snapshot) || null;

  const live = (await loadSoData(db, programId, planId))!;
  const liveHash = hashSoData(live);
  const snaps = await listSnapshots(db, planId);
  const snap = snapId ? await getSnapshot(db, planId, snapId) : null;
  if (snapId && !snap) notFound();
  const d: SoData = snap ? snap.data : live;
  const r = computeSo(d);
  const back = `/results?program=${encodeURIComponent(d.program.code)}`;

  return (
    <>
      <Link href={back} className="text-sm text-neutral-500 hover:text-neutral-900">← {d.program.code} SO results</Link>
      <PageHeader
        title={`SO ${d.so.number} result · ${d.term}`}
        description={d.so.statement}
        actions={
          snap ? (
            <Badge tone={snap.hash === liveHash ? "neutral" : "muted"}>
              Snapshot of {snap.createdAt.toLocaleString("en-PH")}{snap.hash === liveHash ? "" : " · out of date"}
            </Badge>
          ) : (
            <Badge tone="accent">Live</Badge>
          )
        }
      />
      <div className="space-y-6">
        <Link href={`/results/${planId}/report`} className={buttonClass()}>SO Assessment Report</Link>
        {snap && snap.hash !== liveHash && (
          <p role="status" className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Ratings, class lists or the plan changed after this snapshot. It still shows the numbers as they were. <Link href={`/results/${planId}`} className="underline">See the live result</Link>.
          </p>
        )}

        <Card title="Degree of attainment">
          {r.doa ? (
            <>
              <p className="text-3xl font-semibold tabular-nums">
                {pct(r.doa)}{" "}
                <span className="align-middle text-base font-medium">{r.attained ? "ATTAINED" : "NOT ATTAINED"}</span>
              </p>
              <p className="mt-1 text-sm text-neutral-600">
                Target {fmtX(r.target)}%{d.targetSource ? ` (${d.targetSource})` : ""}, each student expected to obtain Satisfactory (4) or higher.
                Combined mean rating {fmt2(r.combinedMean)} out of 6 ({pct(r.combinedMeanPct)}).
              </p>
              {r.belowExpected.length > 0 && (
                <p className="mt-2 text-sm text-amber-900">
                  Mean rating below the expected {fmtX(r.expectedMean)}%: {r.belowExpected.join("; ")}. Needs CQI even if the SO is attained.
                </p>
              )}
              <div className="mt-4 space-y-0.5 rounded-md bg-neutral-50 p-3 font-mono text-xs leading-relaxed">
                {r.solution.map((l, i) => (
                  <div key={i}>{l}</div>
                ))}
              </div>
            </>
          ) : (
            <p className="text-sm text-neutral-500">No ratings yet{d.sources.length ? "" : ", and the plan has no sources"}.</p>
          )}
        </Card>

        <Card title="Sources of data">
          <Grid
            head={["Source", "Level", "N", "X", "n", "n·X", "Course attainment", "Mean (%)"]}
            rows={[
              ...r.sources.map((s, i) => [
                s.label, d.sources[i].level ? LEVEL[d.sources[i].level!] : "—", s.N, fmtX(s.X), s.n, fmt2(s.nX), pct(s.attainment), pct(s.meanPct),
              ]),
              ["Σ", "", "", "", "", fmt2(r.denominator), "", ""],
            ]}
          />
        </Card>

        {r.sources.map((s, i) => {
          const src = d.sources[i];
          const notRated = src.students.filter((x) => x.ratings.every((v) => v === null));
          return (
            <Card key={i} title={s.label} description={`Sections: ${src.sections.map((x) => `${x.name} (${x.size}${x.faculty ? `, ${x.faculty}` : ""}${x.submitted ? "" : ", not submitted"})`).join(", ") || "none"}`}>
              <Grid
                head={["PI", "W", "n", "P", "% Satisfactory", "Mean", "Mean (%)", "Below 4", "At 4"]}
                rows={s.pis.map((p, j) => [
                  <span key="pi" title={src.pis[j].statement}>{piName(src.pis[j], j)} <span className="text-neutral-500">{src.pis[j].statement}</span></span>,
                  s.W[j].fmt(2), p.n, p.P, pct(p.pct), fmt2(p.mean), pct(p.meanPct), p.unsat, `${p.atThreshold} (${pct(p.atThresholdPct)})`,
                ])}
              />
              {src.sections.length > 1 && (
                <div className="mt-4">
                  <h3 className="mb-2 text-sm font-medium">By section</h3>
                  <Grid
                    head={["Section", ...src.pis.map((p, j) => `${piName(p, j)}: % Sat · mean`)]}
                    rows={src.sections.map((sec) => {
                      const rows = src.students.filter((x) => x.section === sec.name);
                      return [sec.name, ...src.pis.map((_, j) => cell(piStats(rows.map((x) => x.ratings[j]))))];
                    })}
                  />
                </div>
              )}
              {src.excluded.length > 0 && (
                <p className="mt-3 text-sm text-neutral-600">
                  Excluded: {src.excluded.map((x) => `${x.name}${x.reason ? ` (${x.reason})` : ""}`).join("; ")}.
                </p>
              )}
              {notRated.length > 0 && (
                <details className="mt-3 text-sm">
                  <summary className="cursor-pointer text-neutral-600">{notRated.length} not rated (excluded from n)</summary>
                  <ul className="mt-1 pl-4 text-neutral-600">
                    {notRated.map((x) => (
                      <li key={x.studentNo}>{x.name} · {x.studentNo} · {x.section}</li>
                    ))}
                  </ul>
                </details>
              )}
            </Card>
          );
        })}

        <Card title="Snapshots" description="A snapshot freezes the data and numbers for the report. Later changes never alter it.">
          {snaps.length > 0 && (
            <ul className="mb-4 divide-y divide-neutral-100 text-sm">
              {snaps.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <Link href={`/results/${planId}?snapshot=${s.id}`} className={s.id === snap?.id ? "font-medium" : "underline underline-offset-2"}>
                    {s.createdAt.toLocaleString("en-PH")}{s.by ? ` · ${s.by}` : ""}
                  </Link>
                  {s.hash === liveHash ? <Badge>Current</Badge> : <Badge tone="muted">Out of date</Badge>}
                </li>
              ))}
            </ul>
          )}
          {snap && <Link href={`/results/${planId}`} className="mr-3 text-sm underline underline-offset-2">Show live result</Link>}
          {canInProgram(user, "plan.manage", programId) && !snaps.some((s) => s.hash === liveHash) && (
            <form action={saveSnapshotAction.bind(null, planId)} className="mt-2">
              <Button variant="secondary">Save snapshot of the live result</Button>
            </form>
          )}
        </Card>
      </div>
    </>
  );
}

const cell = (p: PiStats) => (p.n ? `${pct(p.pct)} · ${fmt2(p.mean)} (n ${p.n})` : "—");

function Grid({ head, rows }: { head: ReactNode[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto rounded-md border border-neutral-200">
      <table className="w-full text-sm">
        <thead className="border-b border-neutral-200 text-left text-xs text-neutral-500">
          <tr>
            {head.map((h, i) => (
              <th key={i} className="px-3 py-2 font-medium whitespace-nowrap">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100">
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((c, j) => (
                <td key={j} className={`px-3 py-1.5 ${j ? "tabular-nums" : ""}`}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/db";
import { planOverview } from "@/server/plans";
import { pickProgram } from "@/server/programs";
import { pickTerm, termLabel } from "@/server/terms";
import { requirePermission } from "@/lib/session";
import { can, canInProgram } from "@/lib/roles";
import { NoPrograms, NoTerms, ProgramTabs, TermPicker } from "@/components/program-tabs";
import { Badge, Button, Card, PageHeader } from "@/components/ui";
import { createPlanAction } from "./actions";

export const metadata: Metadata = { title: "SO assessment plans" };

export default async function PlansPage({ searchParams }: PageProps<"/plans">) {
  const user = await requirePermission("curriculum.view");
  const db = getDb();
  const sp = await searchParams;
  const { all, program } = await pickProgram(db, sp.program, user.programIds);
  if (!program) return <NoPrograms admin={can(user.roles, "programs.manage")} />;
  const { all: terms, term } = await pickTerm(db, sp.term);
  if (!term) return <NoTerms canAdd={can(user.roles, "terms.manage")} />;
  const edit = canInProgram(user, "plan.manage", program.id);
  const rows = await planOverview(db, program.id, term.id);

  return (
    <>
      <ProgramTabs programs={all} current={program.id} path="/plans" query={`&term=${term.id}`} />
      <TermPicker terms={terms.map((t) => ({ id: t.id, label: termLabel(t) }))} current={term.id} path="/plans" programCode={program.code} />
      <PageHeader
        title={`${program.code} SO assessment plan`}
        description={`${termLabel(term)}. For each SO: the courses and sections assessed, their levels of importance (X), PI weights (W), target and signatories.`}
      />
      {rows.length === 0 && (
        <Card>
          <p className="text-sm text-neutral-500">{program.code} has no Student Outcomes yet. Add them under Outcomes &amp; PIs.</p>
        </Card>
      )}
      <div className="space-y-3">
        {rows.map(({ so, plan, sources, sections, submitted }) => (
          <Card key={so.id}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="mb-1 flex items-center gap-2">
                  <Badge tone="accent">SO {so.number}</Badge>
                  {plan ? (
                    <span className="text-xs text-neutral-500">
                      Target {plan.targetPct}% · {sources.length ? sources.join(", ") : "no sources yet"}
                      {sections > 0 && ` · ratings submitted ${submitted}/${sections} sections`}
                    </span>
                  ) : (
                    <Badge tone="muted">Not planned</Badge>
                  )}
                </div>
                <p className="text-sm">{so.statement}</p>
              </div>
              {plan ? (
                <Link href={`/plans/${plan.id}`} className="text-sm underline underline-offset-2">
                  {edit ? "Edit plan" : "View plan"}
                </Link>
              ) : (
                edit && (
                  <form action={createPlanAction.bind(null, program.id, term.id, so.id)}>
                    <Button variant="secondary">Plan this SO</Button>
                  </form>
                )
              )}
            </div>
          </Card>
        ))}
      </div>
    </>
  );
}

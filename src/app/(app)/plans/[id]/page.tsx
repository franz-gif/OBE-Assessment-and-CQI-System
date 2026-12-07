import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { getDb } from "@/db";
import { getPlan, planProgramId, type Plan } from "@/server/plans";
import { listPrograms } from "@/server/programs";
import { termLabel } from "@/server/terms";
import { requirePermission } from "@/lib/session";
import { canInProgram } from "@/lib/roles";
import { formatFraction } from "@/lib/scale";
import { ActionForm, type FormState } from "@/components/action-form";
import { Badge, Card, Field, Input, inputClass, PageHeader } from "@/components/ui";
import { addSourceAction, removeSourceAction, savePlanSettingsAction, saveSourceAction } from "../actions";

export const metadata: Metadata = { title: "SO assessment plan" };

const LEVEL = { I: "Introductory", E: "Enabling", D: "Demonstrative" } as const;

/** Editors get a working form; everyone else sees the same fields, disabled. */
function Form({ edit, action, label, children, className }: { edit: boolean; action: (s: FormState, d: FormData) => Promise<FormState>; label: string; children: ReactNode; className?: string }) {
  if (edit)
    return (
      <ActionForm action={action} submitLabel={label} variant="secondary" className={className}>
        {children}
      </ActionForm>
    );
  return (
    <fieldset disabled className={className}>
      {children}
    </fieldset>
  );
}

export default async function PlanPage({ params }: PageProps<"/plans/[id]">) {
  const user = await requirePermission("curriculum.view");
  const db = getDb();
  const id = Number((await params).id);
  const programId = await planProgramId(db, id);
  if (programId === null) notFound();
  const p = (await getPlan(db, programId, id))!;
  const program = (await listPrograms(db)).find((x) => x.id === programId)!;
  const edit = canInProgram(user, "plan.manage", programId);
  const sig = [...p.plan.signatories, ...Array(4).fill({ label: "", name: "", title: "" })].slice(0, 4);

  return (
    <>
      <Link href={`/plans?program=${encodeURIComponent(program.code)}&term=${p.term.id}`} className="text-sm text-neutral-500 hover:text-neutral-900">
        ← {program.code} SO assessment plan
      </Link>
      <PageHeader title={`SO ${p.so.number} assessment plan`} description={`${program.code} · ${termLabel(p.term)}`} />
      <p className="-mt-3 mb-6 text-sm">{p.so.statement}</p>

      {p.warnings.length > 0 && (
        <ul role="status" className="mb-6 list-disc rounded-md border border-amber-200 bg-amber-50 py-2 pr-3 pl-7 text-sm text-amber-900">
          {p.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}

      <div className="space-y-6">
        {p.sources.map((s, i) => (
          <SourceCard key={s.id} s={s} index={i} plan={p} edit={edit} programId={programId} />
        ))}
        {p.sources.length === 0 && (
          <Card>
            <p className="text-sm text-neutral-500">No sources of assessment yet.{edit ? " Add the courses that assess this SO below." : ""}</p>
          </Card>
        )}

        {edit && (
          <Card title="Add a source of assessment" description="Courses that demonstrate the SO (D) are listed first. Add the same course twice to assess two of its sections as separate sources.">
            <ActionForm action={addSourceAction.bind(null, programId, p.plan.id)} submitLabel="Add source" variant="secondary" className="flex flex-wrap items-end gap-2">
              <select name="courseId" aria-label="Course" className={`${inputClass} max-w-md`} required defaultValue="">
                <option value="" disabled>Choose a course</option>
                {p.candidates.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} – {c.title}
                    {c.level ? ` (${c.level})` : ""}
                  </option>
                ))}
              </select>
            </ActionForm>
          </Card>
        )}

        <Card title="Target and signatories" description="Printed in the SO Assessment Report.">
          <Form edit={edit} action={savePlanSettingsAction.bind(null, programId, p.plan.id)} label="Save" className="space-y-4">
            <div className="grid gap-4 md:grid-cols-3">
              <Field label="Target level of attainment (%)" hint="The SO is attained at or above this.">
                <Input name="targetPct" type="number" min={1} max={100} step="any" defaultValue={p.plan.targetPct} required />
              </Field>
              <Field label="Expected mean rating (%)" hint="Sources below it are flagged for CQI.">
                <Input name="expectedMeanPct" type="number" min={1} max={100} step="any" defaultValue={p.plan.expectedMeanPct} required />
              </Field>
              <Field label="Basis of the target" hint='e.g. "IT Assessment Plan, SY 2025-2026"'>
                <Input name="targetSource" defaultValue={p.plan.targetSource} maxLength={200} />
              </Field>
            </div>
            <fieldset>
              <legend className="mb-2 text-sm font-medium">Signatories</legend>
              <div className="space-y-2">
                {sig.map((g, i) => (
                  <div key={i} className="grid gap-2 md:grid-cols-[9rem_1fr_1fr]">
                    <Input name={`sig${i}_label`} defaultValue={g.label} placeholder="Prepared by:" aria-label={`Signatory ${i + 1} label`} />
                    <Input name={`sig${i}_name`} defaultValue={g.name} placeholder="Name" aria-label={`Signatory ${i + 1} name`} />
                    <Input name={`sig${i}_title`} defaultValue={g.title} placeholder="Title" aria-label={`Signatory ${i + 1} title`} />
                  </div>
                ))}
              </div>
            </fieldset>
          </Form>
        </Card>
      </div>
    </>
  );
}

function SourceCard({ s, index, plan, edit, programId }: { s: Plan["sources"][number]; index: number; plan: Plan; edit: boolean; programId: number }) {
  const chosen = new Map(s.pis.map((x) => [x.piId, x.weight]));
  // The SO's PIs: chosen ones first (in their order), then the other active ones, then older ones.
  const pis = [...plan.pis].sort((a, b) => Number(chosen.has(b.id)) - Number(chosen.has(a.id)) || Number(b.active) - Number(a.active));
  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className="text-xs text-neutral-500">Source {index + 1}</span>
        <h2 className="text-base font-semibold">
          {s.label || `${s.course.code} – ${s.course.title}`}
        </h2>
        {s.level ? <Badge>{LEVEL[s.level]} ({s.level})</Badge> : <Badge tone="muted">Not mapped to this SO</Badge>}
      </div>
      <Form edit={edit} action={saveSourceAction.bind(null, programId, s.id)} label="Save source" className="space-y-5">
        <div className="grid gap-4 md:grid-cols-[1fr_12rem]">
          <Field label="Label in the report (optional)" hint={`Default: ${s.course.title} (${s.course.code})`}>
            <Input name="label" defaultValue={s.label} placeholder={`e.g. ${s.course.code} – Section 1`} maxLength={120} />
          </Field>
          <Field label="Level of importance (X)" hint="e.g. 0.5 or 1/3">
            <Input name="x" defaultValue={formatFraction(s.x)} required />
          </Field>
        </div>

        <fieldset>
          <legend className="mb-2 text-sm font-medium">Sections</legend>
          {s.sections.length === 0 ? (
            <p className="text-sm text-neutral-500">No sections of {s.course.code} in this term yet. Add them under Sections.</p>
          ) : (
            <div className="space-y-2">
              {s.sections.map((x) => (
                <div key={x.id} className="grid gap-2 md:grid-cols-[10rem_1fr] md:items-center">
                  <input type="hidden" name="sectionIds" value={x.id} />
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name={`sec${x.id}`} defaultChecked={x.included} className="accent-neutral-900" /> {x.name}
                    {x.submitted && <Badge tone="muted">Submitted</Badge>}
                  </label>
                  <Input name={`sec${x.id}_reason`} defaultValue={x.excludedReason} placeholder="If excluded: the reason (printed in the CQI actions)" aria-label={`Reason ${x.name} is excluded`} maxLength={300} />
                </div>
              ))}
            </div>
          )}
        </fieldset>

        <fieldset>
          <legend className="mb-2 text-sm font-medium">Performance indicators and weights (W)</legend>
          <div className="divide-y divide-neutral-100 rounded-md border border-neutral-200">
            {pis.map((pi) => (
              <div key={pi.id} className="grid gap-2 px-3 py-2 md:grid-cols-[1fr_7rem] md:items-center">
                <input type="hidden" name="piIds" value={pi.id} />
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" name={`pi${pi.id}`} defaultChecked={chosen.has(pi.id)} className="mt-0.5 accent-neutral-900" />
                  <span>
                    {pi.code && <span className="mr-1.5 font-mono text-xs text-neutral-500">{pi.code}</span>}
                    {pi.statement}
                    {!pi.active && <span className="ml-1.5 text-xs text-neutral-400">(older indicator)</span>}
                  </span>
                </label>
                <Input
                  name={`pi${pi.id}_w`}
                  defaultValue={chosen.has(pi.id) ? formatFraction(chosen.get(pi.id)!) : ""}
                  placeholder="W"
                  aria-label={`Weight for ${pi.code ?? pi.statement}`}
                  className="h-8"
                />
              </div>
            ))}
          </div>
        </fieldset>
      </Form>
      {edit && (
        <details className="mt-4">
          <summary className="cursor-pointer text-sm text-red-700">Remove this source</summary>
          <ActionForm action={removeSourceAction.bind(null, programId, s.id)} submitLabel="Remove source" variant="danger" className="mt-2 space-y-2">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="confirm" className="accent-neutral-900" /> Remove {s.course.code} from this plan
            </label>
          </ActionForm>
        </details>
      )}
    </Card>
  );
}

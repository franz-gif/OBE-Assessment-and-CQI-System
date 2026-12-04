import type { Metadata } from "next";
import { getDb } from "@/db";
import { listOutcomes } from "@/server/outcomes";
import { pickProgram } from "@/server/programs";
import { requirePermission } from "@/lib/session";
import { can, canInProgram } from "@/lib/roles";
import { ActionForm } from "@/components/action-form";
import { NoPrograms, ProgramTabs } from "@/components/program-tabs";
import { Badge, Card, Input, PageHeader, Textarea } from "@/components/ui";
import { addSoAction, savePiAction, saveRubricAction, updateSoAction } from "./actions";
import { SCALE_LABELS } from "@/lib/scale";

export const metadata: Metadata = { title: "Outcomes & PIs" };

type Pi = Awaited<ReturnType<typeof listOutcomes>>[number]["pis"][number];

function Rubric({ pi, edit, programId }: { pi: Pi; edit: boolean; programId: number }) {
  const d = (i: number) => pi.rubric?.[i] ?? "";
  return (
    <details className="mt-1">
      <summary className="cursor-pointer text-xs text-neutral-500">Rubric (ratings 1-6){pi.rubric ? "" : " · scale labels only"}</summary>
      {edit ? (
        <ActionForm action={saveRubricAction.bind(null, programId, pi.id)} submitLabel="Save rubric" variant="secondary" className="mt-2 space-y-2">
          {SCALE_LABELS.map((label, i) => (
            <label key={label} className="grid gap-2 text-sm md:grid-cols-[9rem_1fr]">
              <span className="pt-2 text-xs text-neutral-600">{i + 1} – {label}</span>
              <Textarea name={`r${i + 1}`} rows={1} defaultValue={d(i)} placeholder={`What a ${label} (${i + 1}) performance looks like`} maxLength={600} />
            </label>
          ))}
        </ActionForm>
      ) : (
        <dl className="mt-2 space-y-1 text-xs">
          {SCALE_LABELS.map((label, i) => (
            <div key={label} className="grid grid-cols-[8rem_1fr] gap-2">
              <dt className="text-neutral-500">{i + 1} – {label}</dt>
              <dd>{d(i) || "—"}</dd>
            </div>
          ))}
        </dl>
      )}
    </details>
  );
}

function PiRow({ pi, edit, programId }: { pi: Pi; edit: boolean; programId: number }) {
  if (!edit)
    return (
      <li className="flex gap-3 py-2 text-sm">
        <span className="w-14 shrink-0 font-mono text-xs text-neutral-500">{pi.code ?? "—"}</span>
        <span className="min-w-0 flex-1">
          {pi.statement}
          {pi.note && <span className="block text-xs text-neutral-500">{pi.note}</span>}
          <Rubric pi={pi} edit={false} programId={programId} />
        </span>
      </li>
    );
  return (
    <li className="py-2">
      <ActionForm action={savePiAction.bind(null, programId, { id: pi.id })} submitLabel="Save" variant="secondary" className="grid gap-2 md:grid-cols-[5rem_1fr_auto_auto] md:items-start">
        <Input name="code" defaultValue={pi.code ?? ""} placeholder="Code" aria-label="Code" />
        <div className="space-y-1">
          <Input name="statement" defaultValue={pi.statement} aria-label="Statement" required />
          <Input name="note" defaultValue={pi.note} placeholder="Note (optional)" aria-label="Note" className="h-8 text-xs" />
        </div>
        <label className="flex h-9 items-center gap-1.5 text-sm">
          <input type="checkbox" name="active" defaultChecked={pi.active} className="accent-neutral-900" /> Active
        </label>
      </ActionForm>
      <div className="md:pl-[5.5rem]">
        <Rubric pi={pi} edit programId={programId} />
      </div>
    </li>
  );
}

export default async function OutcomesPage({ searchParams }: PageProps<"/outcomes">) {
  const user = await requirePermission("curriculum.view");
  const db = getDb();
  const { all, program } = await pickProgram(db, (await searchParams).program, user.programIds);
  if (!program) return <NoPrograms admin={can(user.roles, "programs.manage")} />;
  const edit = canInProgram(user, "curriculum.manage", program.id);
  const sos = await listOutcomes(db, program.id);
  const nextNumber = Math.max(0, ...sos.map((s) => s.number)) + 1;

  return (
    <>
      <ProgramTabs programs={all} current={program.id} path="/outcomes" />
      <PageHeader
        title={`${program.code} Student Outcomes and performance indicators`}
        description={
          edit
            ? "Inactive indicators are kept so earlier reports still show the indicators they used."
            : "The program's Student Outcomes and the indicators used to assess them."
        }
      />
      <div className="space-y-4">
        {sos.length === 0 && (
          <Card>
            <p className="text-sm text-neutral-500">
              No Student Outcomes for {program.code} yet.{edit ? " Add them below, or import the curriculum map: its SO columns are created for you." : ""}
            </p>
          </Card>
        )}
        {sos.map((so) => {
          const active = so.pis.filter((p) => p.active);
          const old = so.pis.filter((p) => !p.active);
          return (
            <Card key={so.id}>
              <div className="mb-3 flex items-center gap-2">
                <Badge tone="accent">SO {so.number}</Badge>
                <span className="text-xs text-neutral-500">{active.length} active indicators</span>
              </div>
              {edit ? (
                <ActionForm action={updateSoAction.bind(null, program.id, so.id)} submitLabel="Save statement" variant="secondary" className="space-y-2">
                  <Textarea name="statement" defaultValue={so.statement} rows={2} aria-label={`SO ${so.number} statement`} required />
                </ActionForm>
              ) : (
                <p className="text-sm font-medium">{so.statement}</p>
              )}

              <h3 className="mt-5 text-xs font-medium uppercase tracking-wide text-neutral-500">Performance indicators</h3>
              <ul className="divide-y divide-neutral-100">
                {active.map((pi) => (
                  <PiRow key={pi.id} pi={pi} edit={edit} programId={program.id} />
                ))}
              </ul>

              {old.length > 0 && (
                <details className="mt-2 rounded-md bg-neutral-50 px-3 py-2">
                  <summary className="cursor-pointer text-sm text-neutral-600">Older indicators ({old.length})</summary>
                  <ul className="divide-y divide-neutral-100">
                    {old.map((pi) => (
                      <PiRow key={pi.id} pi={pi} edit={edit} programId={program.id} />
                    ))}
                  </ul>
                </details>
              )}

              {edit && (
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm font-medium">Add an indicator</summary>
                  <ActionForm action={savePiAction.bind(null, program.id, { soId: so.id })} submitLabel="Add" variant="secondary" className="mt-2 grid gap-2 md:grid-cols-[5rem_1fr_auto]">
                    <Input name="code" placeholder="Code" aria-label="Code" />
                    <Input name="statement" placeholder="Statement" aria-label="Statement" required />
                  </ActionForm>
                </details>
              )}
            </Card>
          );
        })}
        {edit && (
          <Card title="Add a Student Outcome">
            <ActionForm action={addSoAction.bind(null, program.id)} submitLabel="Add SO" variant="secondary" className="grid gap-2 md:grid-cols-[6rem_1fr_auto] md:items-start">
              <Input name="number" type="number" min={1} max={30} defaultValue={nextNumber} aria-label="SO number" required />
              <Textarea name="statement" rows={2} placeholder="Statement" aria-label="Statement" required />
            </ActionForm>
          </Card>
        )}
      </div>
    </>
  );
}

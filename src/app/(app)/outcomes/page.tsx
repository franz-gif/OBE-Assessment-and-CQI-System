import type { Metadata } from "next";
import { getDb } from "@/db";
import { listOutcomes } from "@/server/outcomes";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/roles";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, Input, PageHeader, Textarea } from "@/components/ui";
import { savePiAction, updateSoAction } from "./actions";

export const metadata: Metadata = { title: "Outcomes & PIs" };

type Pi = Awaited<ReturnType<typeof listOutcomes>>[number]["pis"][number];

function PiRow({ pi, edit }: { pi: Pi; edit: boolean }) {
  if (!edit)
    return (
      <li className="flex gap-3 py-2 text-sm">
        <span className="w-14 shrink-0 font-mono text-xs text-neutral-500">{pi.code ?? "—"}</span>
        <span>
          {pi.statement}
          {pi.note && <span className="block text-xs text-neutral-500">{pi.note}</span>}
        </span>
      </li>
    );
  return (
    <li className="py-2">
      <ActionForm action={savePiAction.bind(null, { id: pi.id })} submitLabel="Save" variant="secondary" className="grid gap-2 md:grid-cols-[5rem_1fr_auto_auto] md:items-start">
        <Input name="code" defaultValue={pi.code ?? ""} placeholder="Code" aria-label="Code" />
        <div className="space-y-1">
          <Input name="statement" defaultValue={pi.statement} aria-label="Statement" required />
          <Input name="note" defaultValue={pi.note} placeholder="Note (optional)" aria-label="Note" className="h-8 text-xs" />
        </div>
        <label className="flex h-9 items-center gap-1.5 text-sm">
          <input type="checkbox" name="active" defaultChecked={pi.active} className="accent-neutral-900" /> Active
        </label>
      </ActionForm>
    </li>
  );
}

export default async function OutcomesPage() {
  const user = await requirePermission("curriculum.view");
  const edit = can(user.roles, "curriculum.manage");
  const sos = await listOutcomes(getDb());

  return (
    <>
      <PageHeader
        title="Student Outcomes and performance indicators"
        description={
          edit
            ? "Inactive indicators are kept so earlier reports still show the indicators they used."
            : "The program's Student Outcomes and the indicators used to assess them."
        }
      />
      <div className="space-y-4">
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
                <ActionForm action={updateSoAction.bind(null, so.id)} submitLabel="Save statement" variant="secondary" className="space-y-2">
                  <Textarea name="statement" defaultValue={so.statement} rows={2} aria-label={`SO ${so.number} statement`} required />
                </ActionForm>
              ) : (
                <p className="text-sm font-medium">{so.statement}</p>
              )}

              <h3 className="mt-5 text-xs font-medium uppercase tracking-wide text-neutral-500">Performance indicators</h3>
              <ul className="divide-y divide-neutral-100">
                {active.map((pi) => (
                  <PiRow key={pi.id} pi={pi} edit={edit} />
                ))}
              </ul>

              {old.length > 0 && (
                <details className="mt-2 rounded-md bg-neutral-50 px-3 py-2">
                  <summary className="cursor-pointer text-sm text-neutral-600">Older indicators ({old.length})</summary>
                  <ul className="divide-y divide-neutral-100">
                    {old.map((pi) => (
                      <PiRow key={pi.id} pi={pi} edit={edit} />
                    ))}
                  </ul>
                </details>
              )}

              {edit && (
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm font-medium">Add an indicator</summary>
                  <ActionForm action={savePiAction.bind(null, { soId: so.id })} submitLabel="Add" variant="secondary" className="mt-2 grid gap-2 md:grid-cols-[5rem_1fr_auto]">
                    <Input name="code" placeholder="Code" aria-label="Code" />
                    <Input name="statement" placeholder="Statement" aria-label="Statement" required />
                  </ActionForm>
                </details>
              )}
            </Card>
          );
        })}
      </div>
    </>
  );
}

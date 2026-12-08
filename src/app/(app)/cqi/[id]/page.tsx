import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { CQI_ACTION_LABELS, CQI_SOURCE_LABELS, CQI_STATUS_LABELS, cqiAccess, cqiPeople, cqiSteps, findLoop, getCqi, listEvidence } from "@/server/cqi";
import { requirePermission } from "@/lib/session";
import { ActionForm } from "@/components/action-form";
import { Badge, buttonClass, Card, Field, Input, PageHeader, Textarea } from "@/components/ui";
import { draftAction, evaluateAction, evidenceAction, followUpAction, saveAction, statusAction } from "../actions";
import { CqiFields } from "../fields";

export const metadata: Metadata = { title: "CQI item" };

export default async function CqiItemPage({ params }: PageProps<"/cqi/[id]">) {
  const user = await requirePermission("cqi.view");
  const db = getDb();
  const id = Number((await params).id);
  const item = Number.isInteger(id) ? await getCqi(db, id) : null;
  const access = item && (await cqiAccess(db, user, item));
  if (!item || !access) notFound();
  const steps = cqiSteps(user, item, access);
  const evidence = await listEvidence(db, id);
  const people = await cqiPeople(db, item);
  const chair = user.roles.includes("dean") || (user.roles.includes("program_chair") && user.programIds.includes(item.programId));
  const canEvaluate = chair && (item.status === "implemented" || item.status === "evaluated");
  const loop = canEvaluate ? await findLoop(db, item) : null;
  const at = (d: Date | null) => d?.toLocaleString("en-PH");
  const edit = item.status === "prepared";

  return (
    <>
      <Link href="/cqi" className="text-sm text-neutral-500 hover:text-neutral-900">← CQI items</Link>
      <PageHeader
        title={item.title}
        description={item.sources.map((s) => (s === "others" && item.othersSpecify ? item.othersSpecify : CQI_SOURCE_LABELS[s])).join(", ")}
        actions={<Badge tone={item.status === "evaluated" ? "neutral" : "muted"}>{CQI_STATUS_LABELS[item.status]}</Badge>}
      />
      <div className="space-y-6">
        <Card title="Download">
          <div className="flex flex-wrap gap-2">
            <a href={`/cqi/${id}/docx`} className={buttonClass("secondary")}>CQI Form (.docx)</a>
            <Link href={`/print/cqi/${id}`} target="_blank" className={buttonClass("secondary")}>Print view (save as PDF)</Link>
          </div>
        </Card>

        <Card title="Status" description="Endorse: Program Chair or Dean. Recommend and approve: Dean. For Revision returns the form to Prepared.">
          <ul className="mb-3 space-y-0.5 text-sm text-neutral-600">
            <li>Prepared by {people.preparedBy || "—"} · {at(item.preparedAt)}</li>
            {item.endorsedAt && <li>Endorsed by {people.endorsedBy} · {at(item.endorsedAt)}</li>}
            {item.recommendedAt && <li>Recommended {item.recommendedAction ? CQI_ACTION_LABELS[item.recommendedAction] : ""} by {people.recommendedBy} · {at(item.recommendedAt)}</li>}
            {item.approvedAt && <li>Approved by {people.approvedBy} · {at(item.approvedAt)}</li>}
            {item.implementedAt && <li>Implemented · {at(item.implementedAt)}</li>}
            {item.evaluatedAt && <li>Evaluated: {item.effective ? "Effective" : "Not effective"} · {at(item.evaluatedAt)}{item.evaluationNote && ` · ${item.evaluationNote}`}</li>}
          </ul>
          <div className="flex flex-wrap gap-2">
            {steps.map((s) => (
              <ActionForm key={`${s.to}${s.action ?? ""}`} action={statusAction.bind(null, id, s.to, s.action)} submitLabel={s.label} variant={s.action && s.action !== "approval" ? "secondary" : "primary"} className="space-y-2" />
            ))}
            {!steps.length && <p className="text-sm text-neutral-500">Nothing for you to do at this stage.</p>}
          </div>
        </Card>

        <Card
          title="CQI Form"
          description={item.draftedBy ? "Demo draft – review required. Rule-based text from the computed results; read and edit it, then save before it can be endorsed." : edit ? undefined : "The form can be changed only while Prepared."}
        >
          {edit && item.baseline && (
            <ActionForm action={draftAction.bind(null, id)} submitLabel="Redraft (replaces the text below)" variant="secondary" className="mb-6 space-y-2" />
          )}
          {edit ? (
            <ActionForm action={saveAction.bind(null, id)} submitLabel="Save">
              <CqiFields item={item} />
            </ActionForm>
          ) : (
            <dl className="space-y-3 text-sm">
              {(
                [
                  ["Current state / condition / practice", item.currentState],
                  ["Particulars", item.particulars],
                  ["Needed resource/s", item.neededResources],
                  ["Implementation target date", item.targetDate],
                  ["Responsible", item.responsible],
                  ["Expected outcome / benefits", item.expectedOutcome],
                ] as const
              ).map(([k, v]) => (
                <div key={k}>
                  <dt className="font-medium">{k}</dt>
                  <dd className="whitespace-pre-wrap text-neutral-700">{v || "—"}</dd>
                </div>
              ))}
            </dl>
          )}
        </Card>

        {(item.status === "approved" || item.status === "implemented" || item.status === "evaluated") && (
          <Card title="Evidence of implementation" description="PDF, PNG, JPEG, Word or Excel, up to 10 MB each. Do not upload class lists or student ratings.">
            {evidence.length > 0 && (
              <ul className="mb-4 space-y-1 text-sm">
                {evidence.map((e) => (
                  <li key={e.id}>
                    <a href={`/cqi/${id}/evidence/${e.id}`} className="underline underline-offset-2">{e.fileName}</a>
                    <span className="text-xs text-neutral-500"> · {Math.ceil(e.size / 1024)} KB · {e.by ?? "Former user"} · {at(e.uploadedAt)}</span>
                  </li>
                ))}
              </ul>
            )}
            {item.status !== "evaluated" && (
              <ActionForm action={evidenceAction.bind(null, id)} submitLabel="Upload" variant="secondary">
                <Input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx" required aria-label="Evidence file" />
              </ActionForm>
            )}
          </Card>
        )}

        {canEvaluate && (
          <Card title="Closing the loop" description="Was the improvement effective? Compare the results of a later term.">
            {loop ? (
              <p className="mb-4 rounded-md border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm">
                <b>Proposed: {loop.effective ? "Effective" : "Not effective"}</b> ({loop.term}). {loop.text}
              </p>
            ) : (
              <p className="mb-4 text-sm text-neutral-500">{item.baseline ? "No later term has results for the same SO yet." : "No computed baseline: evaluate from the evidence."}</p>
            )}
            <ActionForm action={evaluateAction.bind(null, id)} submitLabel={item.status === "evaluated" ? "Update evaluation" : "Evaluate"}>
              <fieldset className="flex gap-4 text-sm">
                <legend className="sr-only">Result</legend>
                <label className="flex items-center gap-2"><input type="radio" name="effective" value="yes" defaultChecked={item.effective ?? loop?.effective === true} /> Effective</label>
                <label className="flex items-center gap-2"><input type="radio" name="effective" value="no" defaultChecked={item.effective === false || (item.effective === null && loop?.effective === false)} /> Not effective</label>
              </fieldset>
              <Field label="Note">
                <Textarea name="note" defaultValue={item.evaluationNote || loop?.text || ""} rows={3} maxLength={2000} />
              </Field>
            </ActionForm>
            {item.status === "evaluated" && item.effective === false && (
              <ActionForm action={followUpAction.bind(null, id)} submitLabel="Create a follow-up CQI item for the next term" variant="secondary" className="mt-4 space-y-2" />
            )}
          </Card>
        )}
      </div>
    </>
  );
}

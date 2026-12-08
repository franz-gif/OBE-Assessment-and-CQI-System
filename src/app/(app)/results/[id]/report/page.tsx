import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { planProgramId } from "@/server/plans";
import { listComments, nextSteps, reportView } from "@/server/reports";
import { requirePermission } from "@/lib/session";
import { canInProgram, canSeeProgramResults } from "@/lib/roles";
import { ActionForm } from "@/components/action-form";
import { Badge, buttonClass, Card, Field, PageHeader, Textarea } from "@/components/ui";
import { commentAction, draftAction, saveNarrativesAction, statusAction } from "./actions";

export const metadata: Metadata = { title: "SO Assessment Report" };

const STATUS = { draft: "Draft", reviewed: "Reviewed", approved: "Approved" } as const;

export default async function ReportPage({ params }: PageProps<"/results/[id]/report">) {
  const user = await requirePermission("results.view");
  const db = getDb();
  const planId = Number((await params).id);
  const programId = await planProgramId(db, planId);
  if (programId === null || !canSeeProgramResults(user, programId)) notFound();
  const v = (await reportView(db, programId, planId))!;
  const comments = await listComments(db, planId);
  const edit = v.status === "draft" && canInProgram(user, "plan.manage", programId);
  const steps = nextSteps(user, programId, v.status);
  const n = v.narratives;
  const who = (id: string | null | undefined, at: Date | null | undefined) => (id && at ? at.toLocaleString("en-PH") : null);

  return (
    <>
      <Link href={`/results/${planId}`} className="text-sm text-neutral-500 hover:text-neutral-900">← SO {v.data.so.number} result</Link>
      <PageHeader
        title={`SO ${v.data.so.number} Assessment Report · ${v.data.term}`}
        description={`${v.data.program.code}. Numbers and the per-PI paragraphs are generated from the ratings; the course conclusions, Analysis and CQI actions are written here.`}
        actions={<Badge tone={v.status === "approved" ? "neutral" : "muted"}>{STATUS[v.status]}</Badge>}
      />
      <div className="space-y-6">
        {v.outOfDate && (
          <p role="status" className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Ratings, class lists or the plan changed after this report was approved. The approved report keeps its numbers. To update it, the Dean reopens it.
          </p>
        )}

        <Card title="Download">
          <div className="flex flex-wrap gap-2">
            <a href={`/results/${planId}/report/docx`} className={buttonClass("secondary")}>Word (.docx)</a>
            <Link href={`/print/so-report/${planId}`} target="_blank" className={buttonClass("secondary")}>Print view (save as PDF)</Link>
          </div>
          <p className="mt-2 text-xs text-neutral-500">
            {v.status === "approved"
              ? `Approved ${who(v.row?.approvedBy, v.row?.approvedAt)}; generated from the data and the template (${v.row?.approvedTemplateId ? "an uploaded one" : "the built-in layout"}) in use at approval. To use a newer template, the Dean reopens the report.`
              : "Drafts are marked \"DRAFT – not yet approved\", use the live data and the template active now (see Templates)."}
          </p>
        </Card>

        <Card title="Status" description="Draft → Reviewed (Program Chair or Dean) → Approved (Dean). Approving freezes the data for this report.">
          <ul className="mb-3 text-sm text-neutral-600">
            {v.row?.reviewedAt && <li>Reviewed {who(v.row.reviewedBy, v.row.reviewedAt)}</li>}
            {v.row?.approvedAt && <li>Approved {who(v.row.approvedBy, v.row.approvedAt)}</li>}
          </ul>
          <div className="flex flex-wrap gap-2">
            {steps.map((s) => (
              <ActionForm key={s.to} action={statusAction.bind(null, planId, s.to)} submitLabel={s.label} variant={s.to === "draft" ? "secondary" : "primary"} className="space-y-2" />
            ))}
            {!steps.length && <p className="text-sm text-neutral-500">Nothing for you to do at this stage.</p>}
          </div>
        </Card>

        <Card title="Conclusion (generated)">
          <p className="text-sm">{v.report.conclusion}</p>
        </Card>

        <Card
          title="Course conclusions, Analysis and CQI actions"
          description={v.draftedBy ? "Demo draft – review required. Rule-based text from the computed results; read and edit it, then save." : undefined}
        >
          {edit && (
            <ActionForm action={draftAction.bind(null, planId)} submitLabel={Object.keys(n.conclusions).length || n.analysis.length ? "Redraft (replaces the text below)" : "Draft the text"} variant="secondary" className="mb-6 space-y-2" />
          )}
          {edit ? (
            <ActionForm action={saveNarrativesAction.bind(null, planId)} submitLabel="Save text">
              {v.report.blocks.map((b) => (
                <Field key={b.key} label={`Conclusion for ${b.key}`} hint="Printed after the course's per-PI paragraphs.">
                  <Textarea name={`c:${b.key}`} defaultValue={n.conclusions[b.key] ?? ""} rows={4} maxLength={3000} />
                </Field>
              ))}
              <Field label="Analysis" hint="One bullet per line.">
                <Textarea name="analysis" defaultValue={n.analysis.join("\n")} rows={6} />
              </Field>
              <Field
                label="CQI actions"
                hint={`One action per line.${v.cqiItemActions.length ? ` The ${v.cqiItemActions.length} saved CQI item(s) of this SO are added after these.` : ""}${v.report.exclusions.length ? " Excluded sections are added at the end automatically." : ""}`}
              >
                <Textarea name="cqiActions" defaultValue={n.cqiActions.join("\n")} rows={6} />
              </Field>
            </ActionForm>
          ) : (
            <div className="space-y-4 text-sm">
              {v.report.blocks.map((b) => (
                <div key={b.key}>
                  <h3 className="font-medium">{b.key}</h3>
                  <p className="text-neutral-700">{n.conclusions[b.key] || "—"}</p>
                </div>
              ))}
              <div>
                <h3 className="font-medium">Analysis</h3>
                <ul className="list-disc pl-5 text-neutral-700">{n.analysis.length ? n.analysis.map((t, i) => <li key={i}>{t}</li>) : <li>—</li>}</ul>
              </div>
              <div>
                <h3 className="font-medium">CQI actions</h3>
                <ul className="list-disc pl-5 text-neutral-700">
                  {[...n.cqiActions, ...v.cqiItemActions, ...v.report.exclusions].map((t, i) => <li key={i}>{t}</li>)}
                </ul>
              </div>
              {v.status !== "draft" && <p className="text-xs text-neutral-500">To change the text, return the report to Draft.</p>}
            </div>
          )}
        </Card>

        <Card title="Comments">
          {comments.length > 0 && (
            <ul className="mb-4 space-y-3 text-sm">
              {comments.map((c) => (
                <li key={c.id}>
                  <div className="text-xs text-neutral-500">{c.by ?? "Former user"} · {c.createdAt.toLocaleString("en-PH")}</div>
                  <p className="whitespace-pre-wrap">{c.body}</p>
                </li>
              ))}
            </ul>
          )}
          <ActionForm action={commentAction.bind(null, planId)} submitLabel="Add comment" variant="secondary">
            <Textarea name="body" rows={3} maxLength={4000} aria-label="Comment" required />
          </ActionForm>
        </Card>
      </div>
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/db";
import { coView } from "@/server/co";
import { termLabel } from "@/server/terms";
import { pct } from "@/lib/attainment";
import { canInProgram } from "@/lib/roles";
import { requireStudentAccess } from "@/lib/session";
import { ActionForm } from "@/components/action-form";
import { Badge, buttonClass, Card, Field, Input, PageHeader, Textarea, inputClass } from "@/components/ui";
import { RatingForm } from "../ratings/rating-grid";
import { addAssessmentAction, deleteAssessmentAction, importScoresAction, saveCoSettingsAction, saveScoresAction } from "./actions";

export const metadata: Metadata = { title: "CO assessment" };

export default async function CoPage({ params }: PageProps<"/sections/[id]/co">) {
  const { user, section: s } = await requireStudentAccess(Number((await params).id));
  const v = await coView(getDb(), s);
  const coCode = new Map(v.cos.map((c) => [c.id, c.code]));
  const values = Object.fromEntries(v.scores.map((x) => [`${x.studentId}:${x.assessmentId}`, x.points]));

  return (
    <>
      <Link href={`/sections/${s.id}`} className="text-sm text-neutral-500 hover:text-neutral-900">← {s.course.code} – {s.name}</Link>
      <PageHeader
        title={`CO assessment: ${s.course.code} – ${s.name}`}
        description={`${termLabel(s.term)} · separate from the SO ratings. A student meets a CO at ${s.coPassing}% or higher; a CO is met when ${s.coTarget}% of the students do.`}
      />
      <div className="space-y-6">
        <Card title="Course outcomes">
          {v.cos.length ? (
            <ul className="space-y-1 text-sm">
              {v.cos.map((c) => <li key={c.id}><span className="font-medium">{c.code}</span> <span className="text-neutral-600">{c.statement}</span></li>)}
            </ul>
          ) : (
            <p className="text-sm text-neutral-500">
              {s.course.code} has no course outcomes yet.{" "}
              {canInProgram(user, "curriculum.manage", s.programId) ? <Link href={`/curriculum/courses/${s.courseId}`} className="underline">Add them on the course page.</Link> : "The Program Chair adds them on the course page."}
            </p>
          )}
        </Card>

        {v.cos.length > 0 && (
          <Card title="Assessments" description="Each assessment or rubric criterion counts toward one CO. A task that covers two COs: add one criterion per CO with its own points.">
            {v.assessments.length > 0 && (
              <ul className="mb-4 divide-y divide-neutral-100 text-sm">
                {v.assessments.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-2 py-1.5">
                    <span><span className="font-medium">{a.name}</span> <span className="text-neutral-500">· {coCode.get(a.coId)} · max {a.maxPoints}</span></span>
                    <ActionForm action={deleteAssessmentAction.bind(null, s.id, a.id)} submitLabel="Remove" variant="secondary" className="space-y-1" />
                  </li>
                ))}
              </ul>
            )}
            <ActionForm action={addAssessmentAction.bind(null, s.id)} submitLabel="Add assessment" variant="secondary" className="grid gap-2 md:grid-cols-[1fr_8rem_8rem_auto]">
              <Input name="name" placeholder="e.g. Quiz 1" aria-label="Assessment name" required maxLength={80} />
              <select name="coId" aria-label="CO" required className={inputClass} defaultValue="">
                <option value="" disabled>CO…</option>
                {v.cos.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
              </select>
              <Input name="maxPoints" type="number" min="0.01" step="0.01" placeholder="Max points" aria-label="Max points" required />
            </ActionForm>
          </Card>
        )}

        {v.assessments.length > 0 && (
          <Card title="Scores" description="Points earned. Leave a cell blank if the student was not scored on it; enter 0 for work not submitted.">
            {v.roster.length ? (
              <>
                <div className="mb-4 flex flex-wrap items-start gap-2">
                  <a href={`/sections/${s.id}/co/sheet`} className={buttonClass("secondary")}>Download score sheet (.xlsx)</a>
                  <ActionForm action={importScoresAction.bind(null, s.id)} submitLabel="Upload filled sheet" variant="secondary" className="flex flex-wrap items-start gap-2">
                    <Input type="file" name="file" accept=".xlsx,.csv" required aria-label="Score sheet" className="max-w-72" />
                  </ActionForm>
                </div>
                <RatingForm
                  action={saveScoresAction.bind(null, s.id)}
                  submitLabel="Save scores"
                  students={v.roster}
                  pis={v.assessments.map((a) => ({ id: a.id, label: `${a.name} (${a.maxPoints})`, statement: `${coCode.get(a.coId)}, max ${a.maxPoints} points` }))}
                  values={values}
                  pattern="[0-9]+([.,][0-9]{0,2})?"
                />
              </>
            ) : (
              <p className="text-sm text-neutral-500">No students yet. <Link href={`/sections/${s.id}/import`} className="underline">Import the class list</Link> first.</p>
            )}
          </Card>
        )}

        {v.cos.length > 0 && (
          <Card title="CO attainment">
            <div className="mb-4 overflow-x-auto rounded-md border border-neutral-200">
              <table className="w-full text-sm">
                <thead className="border-b border-neutral-200 text-left text-xs uppercase tracking-wide text-neutral-500">
                  <tr>{["CO", "Assessments", "n", "Met", "% met", "Mean score", ""].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {v.result.cos.map((c) => (
                    <tr key={c.id}>
                      <td className="px-3 py-2 font-medium">{c.code}</td>
                      <td className="px-3 py-2 text-neutral-600">{c.assessments.join(", ") || "—"}</td>
                      <td className="px-3 py-2 tabular-nums">{c.n}</td>
                      <td className="px-3 py-2 tabular-nums">{c.met}</td>
                      <td className="px-3 py-2 tabular-nums">{pct(c.metPct)}</td>
                      <td className="px-3 py-2 tabular-nums">{pct(c.meanScorePct)}</td>
                      <td className="px-3 py-2"><Badge tone={c.verdict === "Met" ? "neutral" : "muted"}>{c.verdict}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <a href={`/sections/${s.id}/co/report`} className={buttonClass("secondary", "mb-6")}>CO Assessment Report (.docx)</a>
            <ActionForm action={saveCoSettingsAction.bind(null, s.id)} submitLabel="Save">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Passing score (%)" hint="A student meets a CO at this score or higher.">
                  <Input name="coPassing" type="number" min={1} max={100} defaultValue={s.coPassing} required />
                </Field>
                <Field label="Target (% of students)" hint="The CO is met when this share of students meets it.">
                  <Input name="coTarget" type="number" min={1} max={100} defaultValue={s.coTarget} required />
                </Field>
              </div>
              <Field label="Analysis" hint="Printed in the report. Left blank, the report prints one computed sentence per CO.">
                <Textarea name="coAnalysis" defaultValue={s.coAnalysis} rows={4} maxLength={4000} placeholder={v.summary.join("\n")} />
              </Field>
              <Field label="Improvement actions">
                <Textarea name="coActions" defaultValue={s.coActions} rows={3} maxLength={4000} />
              </Field>
            </ActionForm>
          </Card>
        )}
      </div>
    </>
  );
}

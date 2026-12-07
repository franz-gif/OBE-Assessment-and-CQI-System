"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Button, buttonClass, Card, Input, inputClass } from "@/components/ui";
import { ratingUploadAction } from "../actions";

export function RatingUploadForm({ sectionId }: { sectionId: number }) {
  const [state, action, pending] = useActionState(ratingUploadAction.bind(null, sectionId), undefined);
  const step = state?.step;
  const back = `/sections/${sectionId}/ratings`;

  return (
    <div className="space-y-4">
      {state?.error && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.error}
        </p>
      )}
      {state?.message && (
        <Card>
          <p role="status" className="text-sm">{state.message}</p>
          <Link href={back} className={buttonClass("secondary", "mt-4")}>Back to the ratings</Link>
        </Card>
      )}
      {!step && !state?.message && (
        <Card>
          <form action={action} className="space-y-4">
            <Input type="file" name="file" accept=".xlsx,.csv" required className="py-1.5" />
            <p className="text-xs text-neutral-500">Up to 10 MB. Macro-enabled workbooks are refused. Formulas are read as their saved values.</p>
            <Button disabled={pending}>{pending ? "Reading…" : "Read file"}</Button>
          </form>
        </Card>
      )}
      {step && state?.pis && (
        <form action={action} className="space-y-4">
          <input type="hidden" name="step" value={JSON.stringify({ head: step.head, noCol: step.noCol, firstLine: step.firstLine, rows: step.rows })} />
          <Card title="Columns" description={`Student numbers are read from "${step.head[step.noCol]}". Choose the column of each indicator.`}>
            <div className="space-y-2">
              {state.pis.map((p) => (
                <label key={p.id} className="grid items-center gap-2 text-sm md:grid-cols-[1fr_18rem]">
                  <span>
                    <span className="font-medium">{p.label}</span> <span className="text-neutral-500">{p.statement}</span>
                  </span>
                  <select name={`map:${p.id}`} defaultValue={step.mapping[p.id]} className={inputClass}>
                    <option value={-1}>Not in the file (leave unchanged)</option>
                    {step.head.map((h, i) =>
                      i === step.noCol ? null : (
                        <option key={i} value={i}>
                          Column {i + 1}: {h.length > 50 ? h.slice(0, 50) + "…" : h || "(no header)"}
                        </option>
                      ),
                    )}
                  </select>
                </label>
              ))}
            </div>
          </Card>
          <Card title="Check">
            <ul className="space-y-1 text-sm">
              <li>{step.report.cells.length} ratings to import</li>
              <li>{step.report.blanks} blank cells (left as they are)</li>
              {step.report.notInFile > 0 && <li>{step.report.notInFile} students in the class list are not in the file (left as they are)</li>}
            </ul>
            {step.report.errors.length > 0 && (
              <ul className="mt-3 max-h-64 list-disc overflow-auto rounded-md border border-red-200 bg-red-50 py-2 pr-3 pl-7 text-sm text-red-800">
                {step.report.errors.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            )}
          </Card>
          <div className="flex gap-2">
            <Button name="import" value="0" variant="secondary" disabled={pending}>Check again</Button>
            <Button name="import" value="1" disabled={pending || step.report.errors.length > 0}>{pending ? "Working…" : "Import"}</Button>
            <Link href={back} className={buttonClass("ghost")}>Cancel</Link>
          </div>
        </form>
      )}
    </div>
  );
}

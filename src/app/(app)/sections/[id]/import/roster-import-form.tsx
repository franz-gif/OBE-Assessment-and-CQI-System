"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Button, buttonClass, Card, Input } from "@/components/ui";
import { rosterImportAction } from "../../actions";

export function RosterImportForm({ sectionId }: { sectionId: number }) {
  const [state, action, pending] = useActionState(rosterImportAction.bind(null, sectionId), undefined);
  const p = state?.preview;
  const back = `/sections/${sectionId}`;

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
          <Link href={back} className={buttonClass("secondary", "mt-4")}>Back to the section</Link>
        </Card>
      )}
      {!p && !state?.message && (
        <Card>
          <form action={action} className="space-y-4">
            <Input type="file" name="file" accept=".xlsx,.csv" required className="py-1.5" />
            <p className="text-xs text-neutral-500">Up to 10 MB and 500 students. Macro-enabled workbooks are refused.</p>
            <Button disabled={pending}>{pending ? "Reading…" : "Read file"}</Button>
          </form>
        </Card>
      )}
      {p && (
        <>
          <Card title={`Found ${p.rows.length} students`} description="Matched by student number. Names of students already in the system are updated.">
            {p.warnings.length > 0 && (
              <ul className="mb-4 list-disc rounded-md border border-amber-200 bg-amber-50 py-2 pr-3 pl-7 text-sm text-amber-900">
                {p.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            )}
            <div className="max-h-96 overflow-auto rounded-md border border-neutral-200">
              <table className="w-full text-sm">
                <tbody className="divide-y divide-neutral-100">
                  {p.rows.map((r, i) => (
                    <tr key={r.studentNo}>
                      <td className="w-12 px-3 py-1.5 tabular-nums text-neutral-500">{i + 1}</td>
                      <td className="px-3 py-1.5 font-mono text-xs">{r.studentNo}</td>
                      <td className="px-3 py-1.5">{r.name}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <form action={action} className="space-y-3">
            <input type="hidden" name="confirmed" value={JSON.stringify(p.rows)} />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="removeMissing" className="accent-neutral-900" />
              Remove students who are in the section but not in this file
            </label>
            <div className="flex gap-2">
              <Button disabled={pending}>{pending ? "Importing…" : "Import"}</Button>
              <Link href={back} className={buttonClass("secondary")}>Cancel</Link>
            </div>
          </form>
        </>
      )}
    </div>
  );
}

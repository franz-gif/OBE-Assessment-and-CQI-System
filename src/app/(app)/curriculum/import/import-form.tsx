"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Button, buttonClass, Card, Input } from "@/components/ui";
import { importAction } from "../actions";

export function ImportForm({ programId, programCode }: { programId: number; programCode: string }) {
  const [state, action, pending] = useActionState(importAction.bind(null, programId), undefined);
  const back = `/curriculum?program=${encodeURIComponent(programCode)}`;
  const p = state?.preview;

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
          <Link href={back} className={buttonClass("secondary", "mt-4")}>Back to the map</Link>
        </Card>
      )}

      {!p && !state?.message && (
        <Card>
          <form action={action} className="space-y-4">
            <Input type="file" name="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" required className="py-1.5" />
            <p className="text-xs text-neutral-500">DOCX only, up to 10 MB. Files with macros are refused.</p>
            <Button disabled={pending}>{pending ? "Reading…" : "Read file"}</Button>
          </form>
        </Card>
      )}

      {p && (
        <>
          <Card title={`Found ${p.courses.length} courses and SO ${p.soNumbers.join(", ")}`} description="Courses are matched by code within this program. Their marks and links are replaced by the file's. Courses missing from the file are left as they are.">
            {p.warnings.length > 0 && (
              <ul className="mb-4 list-disc rounded-md border border-amber-200 bg-amber-50 py-2 pr-3 pl-7 text-sm text-amber-900">
                {p.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            )}
            <div className="max-h-96 overflow-auto rounded-md border border-neutral-200">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-white text-xs uppercase tracking-wide text-neutral-500">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">Year level</th>
                    <th className="px-3 py-2 text-left font-medium">Course</th>
                    {p.soNumbers.map((n) => (
                      <th key={n} className="px-2 py-2 text-center font-medium">SO {n}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {p.courses.map((c) => (
                    <tr key={c.code}>
                      <td className="px-3 py-1.5 text-xs text-neutral-500">{c.yearGroup}</td>
                      <td className="px-3 py-1.5">
                        <span className="font-medium">{c.code}</span> {c.title}
                      </td>
                      {p.soNumbers.map((n) => (
                        <td key={n} className="px-2 py-1.5 text-center">{c.levels[n] ?? "–"}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {p.names.length > 0 && <p className="mt-3 text-xs text-neutral-500">{p.names.length} names under the table will be stored (not printed unless switched on).</p>}
          </Card>
          <form action={action} className="flex gap-2">
            <input type="hidden" name="confirmed" value={JSON.stringify({ courses: p.courses, names: p.names })} />
            <Button disabled={pending}>{pending ? "Importing…" : "Import"}</Button>
            <Link href={back} className={buttonClass("secondary")}>Cancel</Link>
          </form>
        </>
      )}
    </div>
  );
}

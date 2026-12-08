"use client";

import { startTransition, useActionState, type KeyboardEvent } from "react";
import { RATING_DECIMALS, SCALE_MAX } from "@/lib/scale";
import type { FormState } from "@/components/action-form";
import { Button } from "@/components/ui";

type Pi = { id: number; label: string; statement: string };
type Student = { id: number; studentNo: string; name: string };

// pattern: the allowed cell text (default: a rating); reused for CO scores.
type Props = { students: Student[]; pis: Pi[]; values: Record<string, number>; pattern?: string };

/**
 * The editable grid. Submitted by hand rather than with <form action>, because React resets a form after its
 * action runs: one wrong value would wipe everything typed since the last save.
 */
export function RatingForm({ action, submitLabel = "Save ratings", ...grid }: Props & { action: (s: FormState, d: FormData) => Promise<FormState>; submitLabel?: string }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      <RatingGrid {...grid} readOnly={false} />
      {state?.error && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.error}
        </p>
      )}
      {state?.message && (
        <p role="status" className="rounded-md border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm text-neutral-700">
          {state.message}
        </p>
      )}
      <Button type="submit" disabled={pending}>{pending ? "Saving…" : submitLabel}</Button>
    </form>
  );
}

/** One input per student and PI. Enter and the up/down arrows move down/up the same column. */
export function RatingGrid({ students, pis, values, readOnly, pattern }: Props & { readOnly: boolean }) {
  function move(e: KeyboardEvent<HTMLInputElement>) {
    const step = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" || e.key === "Enter" ? 1 : 0;
    if (!step) return;
    e.preventDefault();
    const { row, col } = e.currentTarget.dataset;
    const next = e.currentTarget.form?.querySelector<HTMLInputElement>(`input[data-row="${Number(row) + step}"][data-col="${col}"]`);
    next?.focus();
    next?.select();
  }
  return (
    <div className="max-h-[70vh] overflow-auto rounded-md border border-neutral-200">
      <table className="text-sm">
        <thead className="sticky top-0 z-10 bg-white text-left text-xs text-neutral-500">
          <tr className="border-b border-neutral-200">
            <th className="sticky left-0 bg-white px-3 py-2 font-medium">No.</th>
            <th className="sticky left-10 bg-white px-3 py-2 font-medium">Student</th>
            {pis.map((p) => (
              <th key={p.id} title={p.statement} className="min-w-24 px-2 py-2 text-center font-medium whitespace-nowrap">
                {p.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100">
          {students.map((s, r) => (
            <tr key={s.id}>
              <td className="sticky left-0 bg-white px-3 py-1 tabular-nums text-neutral-500">{r + 1}</td>
              <td className="sticky left-10 bg-white px-3 py-1 whitespace-nowrap">
                {s.name} <span className="font-mono text-xs text-neutral-400">{s.studentNo}</span>
              </td>
              {pis.map((p, c) => {
                const v = values[`${s.id}:${p.id}`];
                return (
                  <td key={p.id} className="px-2 py-1 text-center">
                    {readOnly ? (
                      <span className="tabular-nums">{v ?? "–"}</span>
                    ) : (
                      <input
                        name={`r:${s.id}:${p.id}`}
                        defaultValue={v ?? ""}
                        inputMode="decimal"
                        autoComplete="off"
                        pattern={pattern ?? (RATING_DECIMALS ? `[1-${SCALE_MAX}]([.,][0-9]{0,${RATING_DECIMALS}})?` : `[1-${SCALE_MAX}]`)}
                        aria-label={`${s.name}, ${p.label}`}
                        data-row={r}
                        data-col={c}
                        onKeyDown={move}
                        className="w-16 rounded border border-neutral-300 px-2 py-1 text-center tabular-nums focus:border-neutral-900 focus:outline-none invalid:border-red-400"
                      />
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

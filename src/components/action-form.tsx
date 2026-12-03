"use client";

import { useActionState, type ReactNode } from "react";
import { Button } from "./ui";

export type FormState = { error?: string; message?: string } | undefined;

/** A form bound to a server action that returns { error } or { message }. */
export function ActionForm({
  action,
  submitLabel,
  children,
  variant = "primary",
  className = "space-y-4",
}: {
  action: (prev: FormState, data: FormData) => Promise<FormState>;
  submitLabel: string;
  children?: ReactNode;
  variant?: "primary" | "secondary" | "danger";
  className?: string;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <form action={formAction} className={className}>
      {children}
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
      <Button type="submit" variant={variant} disabled={pending}>
        {pending ? "Saving…" : submitLabel}
      </Button>
    </form>
  );
}

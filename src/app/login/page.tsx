import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { getSettings } from "@/server/settings";
import { getCurrentUser } from "@/lib/session";
import { ActionForm } from "@/components/action-form";
import { Field, Input } from "@/components/ui";
import { login } from "./actions";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/dashboard");
  const s = await getSettings(getDb());
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          {s.logo && (
            // eslint-disable-next-line @next/next/no-img-element -- data URL from settings
            <img src={s.logo} alt="" className="mx-auto mb-4 h-14 w-14 object-contain" />
          )}
          <div className="mx-auto mb-3 h-1 w-10 rounded bg-accent" />
          <h1 className="text-lg font-semibold tracking-tight">OBE Assess</h1>
          <p className="mt-1 text-sm text-neutral-500">
            {s.institutionName}
            {s.campus && ` – ${s.campus}`}
          </p>
        </div>
        <div className="rounded-lg border border-neutral-200 bg-white p-6">
          <ActionForm action={login} submitLabel="Sign in">
            <Field label="Email">
              <Input name="email" type="email" autoComplete="username" required autoFocus />
            </Field>
            <Field label="Password">
              <Input name="password" type="password" autoComplete="current-password" required />
            </Field>
          </ActionForm>
        </div>
        <p className="mt-4 text-center text-xs text-neutral-500">Accounts are created by the administrator.</p>
      </div>
    </main>
  );
}

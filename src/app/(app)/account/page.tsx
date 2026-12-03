import type { Metadata } from "next";
import { requireUser } from "@/lib/session";
import { ROLE_LABELS } from "@/lib/roles";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Input, PageHeader } from "@/components/ui";
import { changePassword } from "./actions";

export const metadata: Metadata = { title: "My account" };

export default async function AccountPage() {
  const user = await requireUser({ allowPasswordChange: true });
  return (
    <>
      <PageHeader title="My account" />
      {user.mustChangePassword && (
        <p className="mb-6 rounded-md border border-accent bg-yellow-50 px-4 py-3 text-sm">
          Please choose a new password before you continue. Your current password was set by the administrator.
        </p>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Profile">
          <dl className="space-y-2 text-sm">
            <div><dt className="text-neutral-500">Name</dt><dd>{user.name}</dd></div>
            <div><dt className="text-neutral-500">Email</dt><dd>{user.email}</dd></div>
            <div><dt className="text-neutral-500">Roles</dt><dd>{user.roles.map((r) => ROLE_LABELS[r]).join(", ")}</dd></div>
          </dl>
          <p className="mt-4 text-xs text-neutral-500">To change your name or roles, ask the administrator.</p>
        </Card>
        <Card title="Change password" description="At least 10 characters.">
          <ActionForm action={changePassword} submitLabel="Change password">
            <Field label="Current password">
              <Input name="current" type="password" autoComplete="current-password" required />
            </Field>
            <Field label="New password">
              <Input name="next" type="password" autoComplete="new-password" minLength={10} required />
            </Field>
            <Field label="Repeat new password">
              <Input name="repeat" type="password" autoComplete="new-password" minLength={10} required />
            </Field>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}

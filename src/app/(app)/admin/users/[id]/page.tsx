import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { getUser } from "@/server/users";
import { requirePermission } from "@/lib/session";
import type { Role } from "@/lib/roles";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Input, PageHeader } from "@/components/ui";
import { resetPasswordAction, updateUserAction } from "../actions";
import { RoleCheckboxes } from "../role-checkboxes";
import { ProgramCheckboxes } from "../program-checkboxes";
import { getProgramIds, listPrograms } from "@/server/programs";

export const metadata: Metadata = { title: "Edit user" };

export default async function EditUserPage({ params, searchParams }: PageProps<"/admin/users/[id]">) {
  const admin = await requirePermission("users.manage");
  const { id } = await params;
  const { created } = await searchParams;
  const db = getDb();
  const u = await getUser(db, id);
  if (!u) notFound();
  const [programs, mine] = await Promise.all([listPrograms(db), getProgramIds(db, u.id)]);
  const self = u.id === admin.id;

  return (
    <>
      <Link href="/admin/users" className="text-sm text-neutral-500 hover:text-neutral-900">← Users</Link>
      <PageHeader title={u.name} description={u.email} />
      {created && (
        <p className="mb-6 rounded-md border border-accent bg-yellow-50 px-4 py-3 text-sm">
          Account created. Give the email and temporary password to the user.
        </p>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Details">
          <ActionForm action={updateUserAction.bind(null, u.id)} submitLabel="Save changes">
            <Field label="Full name">
              <Input name="name" defaultValue={u.name} required />
            </Field>
            <RoleCheckboxes selected={u.roles as Role[]} />
            <ProgramCheckboxes programs={programs.filter((p) => p.active || mine.includes(p.id))} selected={mine} />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="active" defaultChecked={u.active} disabled={self} className="accent-neutral-900" />
              Active (inactive users cannot sign in)
            </label>
            {self && <input type="hidden" name="active" value="on" />}
          </ActionForm>
        </Card>
        <Card title="Reset password" description="Sets a temporary password. The user must change it at the next sign-in.">
          <ActionForm action={resetPasswordAction.bind(null, u.id)} submitLabel="Reset password" variant="secondary">
            <Field label="New temporary password" hint="At least 10 characters.">
              <Input name="password" type="text" minLength={10} autoComplete="off" required />
            </Field>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}

import type { Metadata } from "next";
import { requirePermission } from "@/lib/session";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Input, PageHeader } from "@/components/ui";
import { createUserAction } from "../actions";
import { RoleCheckboxes } from "../role-checkboxes";

export const metadata: Metadata = { title: "Add user" };

export default async function NewUserPage() {
  await requirePermission("users.manage");
  return (
    <>
      <PageHeader title="Add user" description="The user signs in with this email and must change the temporary password at first sign-in." />
      <Card className="max-w-xl">
        <ActionForm action={createUserAction} submitLabel="Create account">
          <Field label="Full name">
            <Input name="name" required />
          </Field>
          <Field label="Email">
            <Input name="email" type="email" required />
          </Field>
          <Field label="Temporary password" hint="At least 10 characters. Give it to the user privately.">
            <Input name="password" type="text" minLength={10} autoComplete="off" required />
          </Field>
          <RoleCheckboxes selected={["faculty"]} />
        </ActionForm>
      </Card>
    </>
  );
}

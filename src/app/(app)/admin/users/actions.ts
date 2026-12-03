"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { createUser, resetPassword, updateUser } from "@/server/users";
import { requirePermission } from "@/lib/session";
import type { FormState } from "@/components/action-form";

const str = (d: FormData, k: string) => String(d.get(k) ?? "");

export async function createUserAction(_: FormState, data: FormData): Promise<FormState> {
  const admin = await requirePermission("users.manage");
  const r = await createUser(getDb(), admin.id, {
    email: str(data, "email"),
    name: str(data, "name"),
    roles: data.getAll("roles"),
    programIds: data.getAll("programIds"),
    password: str(data, "password"),
  });
  if (!r.ok) return { error: r.error };
  revalidatePath("/admin/users");
  redirect(`/admin/users/${r.value.id}?created=1`);
}

export async function updateUserAction(id: string, _: FormState, data: FormData): Promise<FormState> {
  const admin = await requirePermission("users.manage");
  const r = await updateUser(getDb(), admin.id, id, {
    name: str(data, "name"),
    roles: data.getAll("roles"),
    programIds: data.getAll("programIds"),
    active: data.get("active") === "on",
  });
  if (!r.ok) return { error: r.error };
  revalidatePath("/admin/users");
  return { message: "Saved." };
}

export async function resetPasswordAction(id: string, _: FormState, data: FormData): Promise<FormState> {
  const admin = await requirePermission("users.manage");
  const r = await resetPassword(getDb(), admin.id, id, str(data, "password"));
  if (!r.ok) return { error: r.error };
  return { message: "Password reset. Give the new temporary password to the user; they must change it at sign-in." };
}

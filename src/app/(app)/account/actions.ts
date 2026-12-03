"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { changeOwnPassword } from "@/server/users";
import { requireUser } from "@/lib/session";
import type { FormState } from "@/components/action-form";

export async function changePassword(_: FormState, data: FormData): Promise<FormState> {
  const user = await requireUser({ allowPasswordChange: true });
  if (data.get("next") !== data.get("repeat")) return { error: "The new passwords do not match." };
  const r = await changeOwnPassword(getDb(), user.id, data.get("current"), data.get("next"));
  if (!r.ok) return { error: r.error };
  if (user.mustChangePassword) {
    revalidatePath("/", "layout"); // the sidebar was limited to "My account" until now
    redirect("/dashboard");
  }
  return { message: "Your password has been changed." };
}

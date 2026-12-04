"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { saveTerm } from "@/server/terms";
import { requirePermission } from "@/lib/session";
import type { FormState } from "@/components/action-form";

export async function saveTermAction(id: number | null, _: FormState, data: FormData): Promise<FormState> {
  const u = await requirePermission("terms.manage");
  const r = await saveTerm(getDb(), u.id, id, {
    semester: String(data.get("semester") ?? ""),
    schoolYear: String(data.get("schoolYear") ?? ""),
    isCurrent: data.get("isCurrent") === "on",
  });
  if (!r.ok) return { error: r.error };
  revalidatePath("/", "layout");
  return { message: id === null ? "Term added." : "Saved." };
}

"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { saveProgram } from "@/server/programs";
import { requirePermission } from "@/lib/session";
import type { FormState } from "@/components/action-form";

export async function saveProgramAction(id: number | null, _: FormState, data: FormData): Promise<FormState> {
  const admin = await requirePermission("programs.manage");
  const r = await saveProgram(getDb(), admin.id, id, {
    code: String(data.get("code") ?? ""),
    name: String(data.get("name") ?? ""),
    department: String(data.get("department") ?? ""),
    active: id === null || data.get("active") === "on",
  });
  if (!r.ok) return { error: r.error };
  revalidatePath("/", "layout");
  return { message: id === null ? "Program added. Assign its Program Chair under Users." : "Saved." };
}

"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { savePi, updateOutcome } from "@/server/outcomes";
import { requirePermission } from "@/lib/session";
import type { FormState } from "@/components/action-form";

export async function updateSoAction(id: number, _: FormState, data: FormData): Promise<FormState> {
  const u = await requirePermission("curriculum.manage");
  const r = await updateOutcome(getDb(), u.id, id, data.get("statement"));
  if (!r.ok) return { error: r.error };
  revalidatePath("/outcomes");
  return { message: "Saved." };
}

export async function savePiAction(target: { id: number } | { soId: number }, _: FormState, data: FormData): Promise<FormState> {
  const u = await requirePermission("curriculum.manage");
  const r = await savePi(getDb(), u.id, target, {
    code: String(data.get("code") ?? ""),
    statement: String(data.get("statement") ?? ""),
    active: "id" in target ? data.get("active") === "on" : true,
    note: String(data.get("note") ?? ""),
  });
  if (!r.ok) return { error: r.error };
  revalidatePath("/outcomes");
  return { message: "id" in target ? "Saved." : "Indicator added." };
}

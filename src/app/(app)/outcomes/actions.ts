"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { addOutcome, savePi, saveRubric, updateOutcome } from "@/server/outcomes";
import { requireProgramPermission } from "@/lib/session";
import type { FormState } from "@/components/action-form";

// programId comes from the browser (bound argument), so access is checked for it and the services refuse
// any SO or PI that is not in that program.
export async function addSoAction(programId: number, _: FormState, data: FormData): Promise<FormState> {
  const u = await requireProgramPermission("curriculum.manage", programId);
  const r = await addOutcome(getDb(), u.id, programId, { number: data.get("number"), statement: data.get("statement") });
  if (!r.ok) return { error: r.error };
  revalidatePath("/outcomes");
  return { message: "Student outcome added." };
}

export async function updateSoAction(programId: number, id: number, _: FormState, data: FormData): Promise<FormState> {
  const u = await requireProgramPermission("curriculum.manage", programId);
  const r = await updateOutcome(getDb(), u.id, programId, id, data.get("statement"));
  if (!r.ok) return { error: r.error };
  revalidatePath("/outcomes");
  return { message: "Saved." };
}

export async function savePiAction(programId: number, target: { id: number } | { soId: number }, _: FormState, data: FormData): Promise<FormState> {
  const u = await requireProgramPermission("curriculum.manage", programId);
  const r = await savePi(getDb(), u.id, programId, target, {
    code: String(data.get("code") ?? ""),
    statement: String(data.get("statement") ?? ""),
    active: "id" in target ? data.get("active") === "on" : true,
    note: String(data.get("note") ?? ""),
  });
  if (!r.ok) return { error: r.error };
  revalidatePath("/outcomes");
  return { message: "id" in target ? "Saved." : "Indicator added." };
}

export async function saveRubricAction(programId: number, piId: number, _: FormState, data: FormData): Promise<FormState> {
  const u = await requireProgramPermission("curriculum.manage", programId);
  const r = await saveRubric(getDb(), u.id, programId, piId, [1, 2, 3, 4, 5, 6].map((n) => String(data.get(`r${n}`) ?? "")));
  if (!r.ok) return { error: r.error };
  revalidatePath("/outcomes");
  return { message: "Rubric saved." };
}

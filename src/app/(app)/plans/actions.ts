"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { addSource, createPlan, removeSource, savePlanSettings, saveSource } from "@/server/plans";
import { requireProgramPermission } from "@/lib/session";
import type { FormState } from "@/components/action-form";

// programId is bound in the page; access is checked for it and the services refuse plans of other programs.
const manage = (programId: number) => requireProgramPermission("plan.manage", programId);
const done = () => revalidatePath("/plans", "layout");
const str = (d: FormData, k: string) => String(d.get(k) ?? "");

export async function createPlanAction(programId: number, termId: number, soId: number) {
  const u = await manage(programId);
  const r = await createPlan(getDb(), u.id, programId, termId, soId);
  if (!r.ok) throw new Error(r.error);
  done();
  redirect(`/plans/${r.value.id}`);
}

export async function savePlanSettingsAction(programId: number, planId: number, _: FormState, data: FormData): Promise<FormState> {
  const u = await manage(programId);
  const signatories = [0, 1, 2, 3].map((i) => ({ label: str(data, `sig${i}_label`), name: str(data, `sig${i}_name`), title: str(data, `sig${i}_title`) }));
  const r = await savePlanSettings(getDb(), u.id, programId, planId, {
    targetPct: str(data, "targetPct"),
    expectedMeanPct: str(data, "expectedMeanPct"),
    targetSource: str(data, "targetSource"),
    signatories,
  });
  if (!r.ok) return { error: r.error };
  done();
  return { message: "Saved." };
}

export async function addSourceAction(programId: number, planId: number, _: FormState, data: FormData): Promise<FormState> {
  const u = await manage(programId);
  const r = await addSource(getDb(), u.id, programId, planId, Number(data.get("courseId")));
  if (!r.ok) return { error: r.error };
  done();
  return { message: "Source added." };
}

export async function saveSourceAction(programId: number, sourceId: number, _: FormState, data: FormData): Promise<FormState> {
  const u = await manage(programId);
  const ids = (k: string) => data.getAll(k).map(Number);
  const r = await saveSource(getDb(), u.id, programId, sourceId, {
    label: str(data, "label"),
    x: str(data, "x"),
    sections: ids("sectionIds").map((id) => ({ sectionId: id, included: data.get(`sec${id}`) === "on", excludedReason: str(data, `sec${id}_reason`) })),
    pis: ids("piIds").map((id) => ({ piId: id, included: data.get(`pi${id}`) === "on", weight: str(data, `pi${id}_w`) })),
  });
  if (!r.ok) return { error: r.error };
  done();
  return { message: "Saved." };
}

export async function removeSourceAction(programId: number, sourceId: number, _: FormState, data: FormData): Promise<FormState> {
  const u = await manage(programId);
  if (data.get("confirm") !== "on") return { error: "Tick the box to confirm." };
  const r = await removeSource(getDb(), u.id, programId, sourceId);
  if (!r.ok) return { error: r.error };
  done();
  return { message: "Source removed." };
}

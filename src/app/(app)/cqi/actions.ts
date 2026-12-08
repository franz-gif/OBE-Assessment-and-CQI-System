"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { getDb } from "@/db";
import {
  addEvidence,
  createManualCqi,
  cqiAccess,
  draftCqi,
  evaluateCqi,
  followUpCqi,
  generateCqi,
  getCqi,
  saveCqiFields,
  setCqiStatus,
  type CqiAction,
  type CqiStatus,
} from "@/server/cqi";
import { requirePermission } from "@/lib/session";
import { canSeeProgramResults } from "@/lib/roles";
import type { FormState } from "@/components/action-form";

/** The id comes from the browser: look the item up and check access again. Anyone else gets 404. */
async function access(id: number, manage = false) {
  const user = await requirePermission("cqi.view");
  const item = await getCqi(getDb(), id);
  const a = item && (await cqiAccess(getDb(), user, item));
  if (!item || !a || (manage && a !== "manage")) notFound();
  return { user, item };
}
const done = (id?: number) => revalidatePath(id ? `/cqi/${id}` : "/cqi", "layout");

const fields = (data: FormData) => ({
  title: String(data.get("title") ?? ""),
  sources: data.getAll("sources").map(String),
  othersSpecify: String(data.get("othersSpecify") ?? ""),
  currentState: String(data.get("currentState") ?? ""),
  particulars: String(data.get("particulars") ?? ""),
  neededResources: String(data.get("neededResources") ?? ""),
  targetDate: String(data.get("targetDate") ?? ""),
  responsible: String(data.get("responsible") ?? ""),
  expectedOutcome: String(data.get("expectedOutcome") ?? ""),
});

export async function generateAction(programId: number, termId: number): Promise<FormState> {
  const user = await requirePermission("cqi.view");
  if (!canSeeProgramResults(user, programId)) notFound();
  const r = await generateCqi(getDb(), user.id, programId, termId);
  done();
  return { message: r.created ? `Created ${r.created} item(s) with demo drafts${r.existing ? `; ${r.existing} already existed` : ""}.` : r.existing ? "No new items: they were all created before." : "The SO results call for no CQI items." };
}

export async function createAction(programId: number, termId: number, _: FormState, data: FormData): Promise<FormState> {
  const user = await requirePermission("cqi.view");
  if (!canSeeProgramResults(user, programId)) notFound();
  const r = await createManualCqi(getDb(), user.id, programId, termId, fields(data));
  if (!r.ok) return { error: r.error };
  done();
  redirect(`/cqi/${r.value.id}`);
}

export async function saveAction(id: number, _: FormState, data: FormData): Promise<FormState> {
  const { user } = await access(id);
  const r = await saveCqiFields(getDb(), user.id, id, fields(data)); // the title is fixed after creation (zod drops it)
  if (!r.ok) return { error: r.error };
  done(id);
  return { message: "Saved." };
}

export async function draftAction(id: number): Promise<FormState> {
  const { user } = await access(id);
  const r = await draftCqi(getDb(), user.id, id);
  if (!r.ok) return { error: r.error };
  done(id);
  return { message: "Drafted. Read and edit the text, then save it." };
}

export async function statusAction(id: number, to: CqiStatus, action: CqiAction | undefined): Promise<FormState> {
  const { user } = await access(id);
  const r = await setCqiStatus(getDb(), user, id, to, action);
  if (!r.ok) return { error: r.error };
  done(id);
  return { message: "Done." };
}

export async function evidenceAction(id: number, _: FormState, data: FormData): Promise<FormState> {
  const { user } = await access(id);
  const file = data.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a file." };
  const r = await addEvidence(getDb(), user.id, id, { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
  if (!r.ok) return { error: r.error };
  done(id);
  return { message: "Uploaded." };
}

export async function evaluateAction(id: number, _: FormState, data: FormData): Promise<FormState> {
  const { user } = await access(id, true);
  const v = data.get("effective");
  if (v !== "yes" && v !== "no") return { error: "Choose Effective or Not effective." };
  const r = await evaluateCqi(getDb(), user, id, v === "yes", String(data.get("note") ?? ""));
  if (!r.ok) return { error: r.error };
  done(id);
  return { message: "Evaluated." };
}

export async function followUpAction(id: number): Promise<FormState> {
  const { user } = await access(id, true);
  const r = await followUpCqi(getDb(), user.id, id);
  if (!r.ok) return { error: r.error };
  done();
  redirect(`/cqi/${r.value.id}`);
}

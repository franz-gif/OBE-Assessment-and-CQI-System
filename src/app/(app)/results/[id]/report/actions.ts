"use server";

import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { planProgramId } from "@/server/plans";
import { addComment, draftReport, saveNarratives, setReportStatus, type ReportStatus } from "@/server/reports";
import { requireUser } from "@/lib/session";
import { canInProgram, canSeeProgramResults } from "@/lib/roles";
import type { FormState } from "@/components/action-form";

/** planId comes from the browser: check it again. Reports hold names and ratings: canSeeProgramResults. */
async function access(planId: number, edit = false) {
  const user = await requireUser();
  const programId = await planProgramId(getDb(), planId);
  if (programId === null || !canSeeProgramResults(user, programId) || (edit && !canInProgram(user, "plan.manage", programId))) notFound();
  return { user, programId };
}
const done = (planId: number) => revalidatePath(`/results/${planId}`, "layout");

export async function draftAction(planId: number): Promise<FormState> {
  const { user, programId } = await access(planId, true);
  const r = await draftReport(getDb(), user.id, programId, planId);
  if (!r.ok) return { error: r.error };
  done(planId);
  return { message: "Drafted. Read and edit the text, then save it." };
}

export async function saveNarrativesAction(planId: number, _: FormState, data: FormData): Promise<FormState> {
  const { user } = await access(planId, true);
  const conclusions: Record<string, string> = {};
  for (const [k, v] of data.entries()) if (k.startsWith("c:")) conclusions[k.slice(2)] = String(v);
  const r = await saveNarratives(getDb(), user.id, planId, { conclusions, analysis: String(data.get("analysis") ?? ""), cqiActions: String(data.get("cqiActions") ?? "") });
  if (!r.ok) return { error: r.error };
  done(planId);
  return { message: "Saved." };
}

export async function statusAction(planId: number, to: ReportStatus): Promise<FormState> {
  const { user, programId } = await access(planId);
  const r = await setReportStatus(getDb(), user, programId, planId, to);
  if (!r.ok) return { error: r.error };
  done(planId);
  revalidatePath("/results", "layout");
  return { message: "Done." };
}

export async function commentAction(planId: number, _: FormState, data: FormData): Promise<FormState> {
  const { user } = await access(planId);
  const r = await addComment(getDb(), user.id, planId, String(data.get("body") ?? ""));
  if (!r.ok) return { error: r.error };
  done(planId);
  return { message: "Comment added." };
}

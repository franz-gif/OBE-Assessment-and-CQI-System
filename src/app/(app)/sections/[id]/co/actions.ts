"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { addAssessment, deleteAssessment, importScores, saveCoSettings, saveScores } from "@/server/co";
import { requireStudentAccess } from "@/lib/session";
import type { FormState } from "@/components/action-form";

// CO scores are student data: the section's faculty, the program's SO Chair and Program Chair, and the Dean.
const done = (id: number) => revalidatePath(`/sections/${id}/co`);

export async function addAssessmentAction(sectionId: number, _: FormState, data: FormData): Promise<FormState> {
  const { user, section } = await requireStudentAccess(sectionId);
  const r = await addAssessment(getDb(), user.id, section, { name: data.get("name"), coId: data.get("coId"), maxPoints: data.get("maxPoints") });
  if (!r.ok) return { error: r.error };
  done(sectionId);
  return { message: "Added." };
}

export async function deleteAssessmentAction(sectionId: number, id: number): Promise<FormState> {
  const { user } = await requireStudentAccess(sectionId);
  const r = await deleteAssessment(getDb(), user.id, sectionId, id);
  if (!r.ok) return { error: r.error };
  done(sectionId);
  return { message: "Deleted." };
}

/** Grid inputs are named r:{studentId}:{assessmentId}; saveScores checks each one belongs to this section. */
export async function saveScoresAction(sectionId: number, _: FormState, data: FormData): Promise<FormState> {
  const { user } = await requireStudentAccess(sectionId);
  const cells: { studentId: number; assessmentId: number; raw: string }[] = [];
  for (const [k, v] of data.entries()) {
    const m = /^r:(\d+):(\d+)$/.exec(k);
    if (m) cells.push({ studentId: Number(m[1]), assessmentId: Number(m[2]), raw: String(v) });
  }
  const r = await saveScores(getDb(), user.id, sectionId, cells);
  if (!r.ok) return { error: r.error };
  done(sectionId);
  return { message: r.value.changed ? `Saved ${r.value.changed} change${r.value.changed === 1 ? "" : "s"}.` : "No changes." };
}

/** The file is read and dropped; nothing of it is kept but the scores. */
export async function importScoresAction(sectionId: number, _: FormState, data: FormData): Promise<FormState> {
  const { user } = await requireStudentAccess(sectionId);
  const file = data.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose an .xlsx or .csv file." };
  if (file.size > 10 * 1024 * 1024) return { error: "The file must be 10 MB or smaller." };
  const r = await importScores(getDb(), user.id, sectionId, { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
  if (!r.ok) return { error: r.error };
  done(sectionId);
  return { message: `Read ${r.value.columns} assessment column${r.value.columns === 1 ? "" : "s"}; ${r.value.changed} score${r.value.changed === 1 ? "" : "s"} changed.` };
}

export async function saveCoSettingsAction(sectionId: number, _: FormState, data: FormData): Promise<FormState> {
  const { user } = await requireStudentAccess(sectionId);
  const r = await saveCoSettings(getDb(), user.id, sectionId, {
    coPassing: data.get("coPassing"),
    coTarget: data.get("coTarget"),
    coAnalysis: String(data.get("coAnalysis") ?? ""),
    coActions: String(data.get("coActions") ?? ""),
  });
  if (!r.ok) return { error: r.error };
  done(sectionId);
  return { message: "Saved." };
}

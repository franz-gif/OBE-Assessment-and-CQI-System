"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { getDb } from "@/db";
import { planProgramId } from "@/server/plans";
import { saveSnapshot } from "@/server/results";
import { requireUser } from "@/lib/session";
import { canInProgram, canSeeProgramResults } from "@/lib/roles";

export async function saveSnapshotAction(planId: number) {
  const user = await requireUser();
  const db = getDb();
  const programId = await planProgramId(db, planId);
  if (programId === null || !canSeeProgramResults(user, programId) || !canInProgram(user, "plan.manage", programId)) notFound();
  const id = await saveSnapshot(db, user.id, programId, planId);
  revalidatePath("/results", "layout");
  redirect(`/results/${planId}?snapshot=${id}`);
}

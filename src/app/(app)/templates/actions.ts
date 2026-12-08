"use server";

import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import type { TemplateType } from "@/db/schema";
import { activateTemplate, canManageTemplates, isTemplateType, uploadTemplate } from "@/server/templates";
import { requirePermission } from "@/lib/session";
import type { FormState } from "@/components/action-form";

/** type and programId come from the browser: check them again. */
async function access(type: TemplateType, programId: number | null) {
  const user = await requirePermission("templates.manage");
  if (!isTemplateType(type) || !canManageTemplates(user, programId)) notFound();
  return user;
}

export async function uploadAction(type: TemplateType, programId: number | null, _: FormState, data: FormData): Promise<FormState> {
  const user = await access(type, programId);
  const file = data.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a .docx file." };
  const r = await uploadTemplate(getDb(), user.id, type, programId, { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
  if (!r.ok) return { error: r.error };
  revalidatePath("/templates");
  return {
    message: r.value.missing.length
      ? `Uploaded as version ${r.value.version}. Warning: it does not use ${r.value.missing.map((t) => `{{${t}}}`).join(", ")}. You can still preview and activate it.`
      : `Uploaded as version ${r.value.version}. Preview it, then activate it.`,
  };
}

export async function activateAction(type: TemplateType, programId: number | null, id: number | null): Promise<FormState> {
  const user = await access(type, programId);
  const r = await activateTemplate(getDb(), user.id, type, programId, id);
  if (!r.ok) return { error: r.error };
  revalidatePath("/templates");
  return { message: id === null ? "The built-in layout is in use." : "Activated." };
}

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { applyCurriculumImport, deleteCourse, saveCourse, saveMapLevels, saveMapNames } from "@/server/curriculum";
import { parseCurriculumMapDocx, type ParsedMap } from "@/server/curriculum-import";
import { DOCX_MAX_BYTES } from "@/server/docx-read";
import { requirePermission } from "@/lib/session";
import type { FormState } from "@/components/action-form";

const done = () => revalidatePath("/curriculum", "layout");

export async function saveGridAction(_: FormState, data: FormData): Promise<FormState> {
  const u = await requirePermission("curriculum.manage");
  const cells = [...data.entries()]
    .filter(([k]) => k.startsWith("cell:"))
    .map(([k, v]) => {
      const [, courseId, soId] = k.split(":");
      return { courseId: Number(courseId), soId: Number(soId), level: String(v) };
    });
  const r = await saveMapLevels(getDb(), u.id, cells);
  if (!r.ok) return { error: r.error };
  done();
  return { message: r.value.changed ? `Saved ${r.value.changed} change${r.value.changed === 1 ? "" : "s"}.` : "No changes." };
}

const courseFields = (d: FormData) => ({
  code: String(d.get("code") ?? ""),
  title: String(d.get("title") ?? ""),
  yearGroup: String(d.get("yearGroup") ?? ""),
  syllabusUrl: String(d.get("syllabusUrl") ?? ""),
  wlapUrl: String(d.get("wlapUrl") ?? ""),
  labManualUrl: String(d.get("labManualUrl") ?? ""),
});

export async function saveCourseAction(id: number | null, _: FormState, data: FormData): Promise<FormState> {
  const u = await requirePermission("curriculum.manage");
  const r = await saveCourse(getDb(), u.id, id, courseFields(data));
  if (!r.ok) return { error: r.error };
  done();
  if (id === null) redirect("/curriculum");
  return { message: "Saved." };
}

export async function deleteCourseAction(id: number, _: FormState, data: FormData): Promise<FormState> {
  const u = await requirePermission("curriculum.manage");
  if (data.get("confirm") !== "on") return { error: "Tick the box to confirm." };
  const r = await deleteCourse(getDb(), u.id, id);
  if (!r.ok) return { error: r.error };
  done();
  redirect("/curriculum");
}

export async function saveNamesAction(_: FormState, data: FormData): Promise<FormState> {
  const u = await requirePermission("curriculum.manage");
  const names = String(data.get("names") ?? "").split(/\r?\n/);
  const r = await saveMapNames(getDb(), u.id, names, data.get("print") === "on");
  if (!r.ok) return { error: r.error };
  done();
  return { message: "Saved." };
}

export type ImportState = { error?: string; preview?: ParsedMap; message?: string } | undefined;

/** Step 1 reads the file and returns what it found; nothing is saved. Step 2 applies the previewed data. */
export async function importAction(_: ImportState, data: FormData): Promise<ImportState> {
  const u = await requirePermission("curriculum.manage");
  const confirmed = data.get("confirmed");
  if (typeof confirmed === "string") {
    let parsed: unknown;
    try {
      parsed = JSON.parse(confirmed);
    } catch {
      return { error: "The preview was damaged. Upload the file again." };
    }
    // The payload came back from the browser, so applyCurriculumImport validates it again.
    const r = await applyCurriculumImport(getDb(), u.id, parsed);
    if (!r.ok) return { error: r.error };
    done();
    const { created, updated, untouched } = r.value;
    return {
      message:
        `Imported: ${created} new, ${updated} updated.` +
        (untouched.length ? ` Not in the file and left unchanged: ${untouched.join(", ")}.` : ""),
    };
  }
  const file = data.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a .docx file." };
  if (file.size > DOCX_MAX_BYTES) return { error: "The file must be 10 MB or smaller." };
  const r = await parseCurriculumMapDocx(new Uint8Array(await file.arrayBuffer()));
  if (!r.ok) return { error: r.error };
  return { preview: r.value };
}

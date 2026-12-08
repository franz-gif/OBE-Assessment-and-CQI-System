"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { deleteCo, saveCo } from "@/server/co";
import { applyCurriculumImport, deleteCourse, getCourse, saveCourse, saveMapLevels, saveMapNames } from "@/server/curriculum";
import { parseCurriculumMapDocx, type ParsedMap } from "@/server/curriculum-import";
import { DOCX_MAX_BYTES } from "@/server/docx-read";
import { requireProgramPermission } from "@/lib/session";
import type { FormState } from "@/components/action-form";

const done = () => revalidatePath("/curriculum", "layout");
const manage = (programId: number) => requireProgramPermission("curriculum.manage", programId);
const mapUrl = (code: string) => `/curriculum?program=${encodeURIComponent(code)}`;

// programId comes from the browser (bound argument): access is checked for it, and the services refuse any
// course, SO or cell that is not in that program.
export async function saveGridAction(programId: number, _: FormState, data: FormData): Promise<FormState> {
  const u = await manage(programId);
  const cells = [...data.entries()]
    .filter(([k]) => k.startsWith("cell:"))
    .map(([k, v]) => {
      const [, courseId, soId] = k.split(":");
      return { courseId: Number(courseId), soId: Number(soId), level: String(v) };
    });
  const r = await saveMapLevels(getDb(), u.id, programId, cells);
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

export async function saveCourseAction(programId: number, programCode: string, id: number | null, _: FormState, data: FormData): Promise<FormState> {
  const u = await manage(programId);
  const r = await saveCourse(getDb(), u.id, programId, id, courseFields(data));
  if (!r.ok) return { error: r.error };
  done();
  if (id === null) redirect(mapUrl(programCode));
  return { message: "Saved." };
}

export async function deleteCourseAction(programId: number, programCode: string, id: number, _: FormState, data: FormData): Promise<FormState> {
  const u = await manage(programId);
  if (data.get("confirm") !== "on") return { error: "Tick the box to confirm." };
  const r = await deleteCourse(getDb(), u.id, programId, id);
  if (!r.ok) return { error: r.error };
  done();
  redirect(mapUrl(programCode));
}

export async function saveNamesAction(programId: number, _: FormState, data: FormData): Promise<FormState> {
  const u = await manage(programId);
  const names = String(data.get("names") ?? "").split(/\r?\n/);
  const r = await saveMapNames(getDb(), u.id, programId, names, data.get("print") === "on");
  if (!r.ok) return { error: r.error };
  done();
  return { message: "Saved." };
}

export type ImportState = { error?: string; preview?: ParsedMap; message?: string } | undefined;

/** Step 1 reads the file and returns what it found; nothing is saved. Step 2 applies the previewed data. */
export async function importAction(programId: number, _: ImportState, data: FormData): Promise<ImportState> {
  const u = await manage(programId);
  const confirmed = data.get("confirmed");
  if (typeof confirmed === "string") {
    let parsed: unknown;
    try {
      parsed = JSON.parse(confirmed);
    } catch {
      return { error: "The preview was damaged. Upload the file again." };
    }
    // The payload came back from the browser, so applyCurriculumImport validates it again.
    const r = await applyCurriculumImport(getDb(), u.id, programId, parsed);
    if (!r.ok) return { error: r.error };
    done();
    const { created, updated, untouched, newSos } = r.value;
    return {
      message:
        `Imported: ${created} new, ${updated} updated.` +
        (newSos.length ? ` Created SO ${newSos.join(", ")}: enter their statements under Outcomes & PIs.` : "") +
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

// ---- Course outcomes (Step 8): the course's program is looked up on the server ----

async function courseAccess(courseId: number) {
  const c = await getCourse(getDb(), courseId);
  if (!c) return null;
  return { user: await manage(c.programId), course: c };
}

export async function saveCoAction(courseId: number, coId: number | null, _: FormState, data: FormData): Promise<FormState> {
  const a = await courseAccess(courseId);
  if (!a) return { error: "Course not found." };
  const r = await saveCo(getDb(), a.user.id, courseId, coId, { code: String(data.get("code") ?? ""), statement: String(data.get("statement") ?? "") });
  if (!r.ok) return { error: r.error };
  revalidatePath(`/curriculum/courses/${courseId}`);
  return { message: "Saved." };
}

export async function deleteCoAction(courseId: number, coId: number): Promise<FormState> {
  const a = await courseAccess(courseId);
  if (!a) return { error: "Course not found." };
  const r = await deleteCo(getDb(), a.user.id, courseId, coId);
  if (!r.ok) return { error: r.error };
  revalidatePath(`/curriculum/courses/${courseId}`);
  return { message: "Deleted." };
}

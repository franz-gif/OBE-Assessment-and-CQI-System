"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { addStudent, applyRoster, deleteSection, removeStudent, saveSection } from "@/server/sections";
import { parseRoster, type ParsedRoster } from "@/server/roster-import";
import { DOCX_MAX_BYTES } from "@/server/docx-read";
import { requireProgramPermission, requireStudentAccess } from "@/lib/session";
import type { FormState } from "@/components/action-form";

const done = () => revalidatePath("/sections", "layout");
const fields = (d: FormData) => ({
  termId: String(d.get("termId") ?? ""),
  courseId: String(d.get("courseId") ?? ""),
  name: String(d.get("name") ?? ""),
  facultyId: String(d.get("facultyId") ?? ""),
});

// programId is bound in the page; access is checked for it and saveSection refuses courses of other programs.
export async function saveSectionAction(programId: number, id: number | null, _: FormState, data: FormData): Promise<FormState> {
  const u = await requireProgramPermission("sections.manage", programId);
  const r = await saveSection(getDb(), u.id, programId, id, fields(data));
  if (!r.ok) return { error: r.error };
  done();
  if (id === null) redirect(`/sections/${r.value.id}`);
  return { message: "Saved." };
}

export async function deleteSectionAction(programId: number, id: number, back: string, _: FormState, data: FormData): Promise<FormState> {
  const u = await requireProgramPermission("sections.manage", programId);
  if (data.get("confirm") !== "on") return { error: "Tick the box to confirm." };
  const r = await deleteSection(getDb(), u.id, programId, id);
  if (!r.ok) return { error: r.error };
  done();
  redirect(back.startsWith("/sections?") ? back : "/sections");
}

export async function addStudentAction(sectionId: number, _: FormState, data: FormData): Promise<FormState> {
  const { user } = await requireStudentAccess(sectionId);
  const r = await addStudent(getDb(), user.id, sectionId, { studentNo: String(data.get("studentNo") ?? ""), name: String(data.get("name") ?? "") });
  if (!r.ok) return { error: r.error };
  done();
  return { message: "Student added." };
}

export async function removeStudentAction(sectionId: number, studentId: number) {
  const { user } = await requireStudentAccess(sectionId);
  await removeStudent(getDb(), user.id, sectionId, studentId);
  done();
}

export type RosterState = { error?: string; preview?: ParsedRoster; message?: string } | undefined;

/** Step 1 reads the file (nothing saved, the file is not kept); step 2 applies the previewed rows. */
export async function rosterImportAction(sectionId: number, _: RosterState, data: FormData): Promise<RosterState> {
  const { user } = await requireStudentAccess(sectionId);
  const confirmed = data.get("confirmed");
  if (typeof confirmed === "string") {
    let rows: unknown;
    try {
      rows = JSON.parse(confirmed);
    } catch {
      return { error: "The preview was damaged. Upload the file again." };
    }
    // Came back from the browser: applyRoster validates the rows again.
    const r = await applyRoster(getDb(), user.id, sectionId, rows, data.get("removeMissing") === "on");
    if (!r.ok) return { error: r.error };
    done();
    const { added, updated, removed, kept } = r.value;
    return {
      message:
        `${added} added, ${updated} already in the section.` +
        (removed ? ` ${removed} not in the file were removed.` : "") +
        (kept ? ` ${kept} not in the file were kept.` : ""),
    };
  }
  const file = data.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose an .xlsx or .csv file." };
  if (file.size > DOCX_MAX_BYTES) return { error: "The file must be 10 MB or smaller." };
  const r = await parseRoster(new Uint8Array(await file.arrayBuffer()), file.name);
  if (!r.ok) return { error: r.error };
  return { preview: r.value };
}

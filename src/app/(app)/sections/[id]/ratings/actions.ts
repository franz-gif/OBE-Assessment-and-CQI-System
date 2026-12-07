"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { getRoster } from "@/server/sections";
import { autoMap, saveRatings, sectionPis, setSubmitted, validateRatingRows, type RatingReport, type SectionPi } from "@/server/ratings";
import { readTable, ROSTER_MAX_ROWS, studentNoColumn } from "@/server/roster-import";
import { DOCX_MAX_BYTES } from "@/server/docx-read";
import { requireStudentAccess } from "@/lib/session";
import type { FormState } from "@/components/action-form";

const done = (id: number) => {
  revalidatePath(`/sections/${id}`, "layout");
  revalidatePath("/plans", "layout");
};

/** Grid inputs are named r:{studentId}:{piId}; saveRatings checks each one belongs to this section. */
export async function saveRatingsAction(sectionId: number, _: FormState, data: FormData): Promise<FormState> {
  const { user, section } = await requireStudentAccess(sectionId);
  const db = getDb();
  const cells: { studentId: number; piId: number; raw: string }[] = [];
  for (const [k, v] of data.entries()) {
    const m = /^r:(\d+):(\d+)$/.exec(k);
    if (m) cells.push({ studentId: Number(m[1]), piId: Number(m[2]), raw: String(v) });
  }
  const roster = await getRoster(db, sectionId);
  const r = await saveRatings(db, user.id, section, roster.map((s) => s.id), cells);
  if (!r.ok) return { error: r.error };
  done(sectionId);
  return { message: r.value.changed ? `Saved ${r.value.changed} change${r.value.changed === 1 ? "" : "s"}.` : "No changes." };
}

export async function submitRatingsAction(sectionId: number, submit: boolean) {
  const { user, section } = await requireStudentAccess(sectionId);
  if (!!section.submittedAt === submit) return;
  await setSubmitted(getDb(), user.id, sectionId, submit);
  done(sectionId);
}

export type UploadStep = { head: string[]; noCol: number; firstLine: number; rows: string[][]; mapping: Record<number, number>; report: RatingReport };
export type UploadState = { error?: string; message?: string; step?: UploadStep; pis?: SectionPi[] } | undefined;

/**
 * 1. Read the file (not kept), find the header row and guess the PI columns.
 * 2. "Check again" re-validates with the chosen columns; rows come back from the browser and are checked again.
 * 3. "Import" saves the valid cells; blank cells leave ratings unchanged.
 */
export async function ratingUploadAction(sectionId: number, prev: UploadState, data: FormData): Promise<UploadState> {
  const { user, section } = await requireStudentAccess(sectionId);
  const db = getDb();
  if (section.submittedAt) return { error: "The ratings were submitted. Reopen the section to change them." };
  const [roster, pis] = await Promise.all([getRoster(db, sectionId), sectionPis(db, section)]);
  if (!pis.length) return { error: "This section is not in any SO plan for its term, so there is nothing to rate." };

  const back = data.get("step");
  if (typeof back === "string") {
    let s: Omit<UploadStep, "mapping" | "report">;
    try {
      s = JSON.parse(back);
      if (!Array.isArray(s.rows) || s.rows.length > ROSTER_MAX_ROWS + 1 || !s.rows.every((r) => Array.isArray(r) && r.every((c) => typeof c === "string")))
        throw new Error();
    } catch {
      return { error: "The upload was damaged. Upload the file again." };
    }
    const width = Math.max(0, ...s.rows.map((r) => r.length), s.head.length);
    const noCol = Number(s.noCol);
    if (!Number.isInteger(noCol) || noCol < 0 || noCol >= width) return { error: "The upload was damaged. Upload the file again." };
    const mapping: Record<number, number> = {};
    for (const p of pis) {
      const c = Number(data.get(`map:${p.id}`) ?? -1);
      mapping[p.id] = Number.isInteger(c) && c >= 0 && c < width && c !== noCol ? c : -1;
    }
    const used = Object.values(mapping).filter((c) => c >= 0);
    if (new Set(used).size !== used.length) return { step: { ...s, noCol, mapping, report: prev?.step?.report ?? emptyReport() }, pis, error: "Two indicators use the same column." };
    const report = validateRatingRows(s.rows, noCol, mapping, roster, pis, Number(s.firstLine) || 1);
    const step = { ...s, noCol, mapping, report };
    if (data.get("import") !== "1") return { step, pis };
    if (report.errors.length) return { step, pis, error: "Fix the problems listed (in the file, then upload it again) or choose other columns." };
    const r = await saveRatings(db, user.id, section, roster.map((x) => x.id), report.cells);
    if (!r.ok) return { step, pis, error: r.error };
    done(sectionId);
    return { message: `Imported. ${r.value.changed} rating${r.value.changed === 1 ? "" : "s"} changed${report.blanks ? `; ${report.blanks} blank cells left as they were` : ""}.` };
  }

  const file = data.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose an .xlsx or .csv file." };
  if (file.size > DOCX_MAX_BYTES) return { error: "The file must be 10 MB or smaller." };
  const t = await readTable(new Uint8Array(await file.arrayBuffer()), file.name);
  if (!t.ok) return { error: t.error };
  const h = t.value.findIndex((r) => studentNoColumn(r) >= 0);
  if (h < 0) return { error: 'No header row found. The file needs a "Student No." column.' };
  const head = t.value[h].map((c) => String(c ?? ""));
  const rows = t.value.slice(h + 1);
  // Keep blank rows in the middle so the row numbers in the report match the file.
  while (rows.length && !rows[rows.length - 1].some((c) => String(c ?? "").trim())) rows.pop();
  if (rows.length > ROSTER_MAX_ROWS) return { error: `The file has more than ${ROSTER_MAX_ROWS} rows.` };
  const noCol = studentNoColumn(head);
  const mapping = autoMap(head, pis);
  const cleanRows = rows.map((r) => r.map((c) => String(c ?? "")));
  return { step: { head, noCol, firstLine: h + 2, rows: cleanRows, mapping, report: validateRatingRows(cleanRows, noCol, mapping, roster, pis, h + 2) }, pis };
}

const emptyReport = (): RatingReport => ({ cells: [], blanks: 0, errors: [], notInFile: 0 });


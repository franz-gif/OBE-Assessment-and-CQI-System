import { eq } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "@/db";
import { institutionSettings, type DocumentCodes } from "@/db/schema";
import { writeAudit } from "./audit";
import type { Result } from "./users";

export const DEFAULT_SETTINGS = {
  institutionName: "Technological Institute of the Philippines",
  campus: "Manila",
  college: "College of Computer Studies",
  department: "Information Technology",
  programName: "Bachelor of Science in Information Technology",
  programCode: "BSIT",
  logo: null as string | null,
  documentCodes: { cqiForm: "TIP-QA-016", cqiRevision: "1 / 2023 Jan 23" } as DocumentCodes,
  mapNames: [] as string[],
  printMapNames: false,
};

export type Settings = typeof DEFAULT_SETTINGS;

export async function getSettings(db: DB): Promise<Settings> {
  const row = await db.query.institutionSettings.findFirst({ where: eq(institutionSettings.id, 1) });
  return row ?? DEFAULT_SETTINGS;
}

const text = (max: number) => z.string().trim().max(max);

export const settingsInput = z.object({
  institutionName: text(200).min(2, "Enter the institution name."),
  campus: text(120),
  college: text(200).min(2, "Enter the college."),
  department: text(200),
  programName: text(200).min(2, "Enter the program name."),
  programCode: text(30).min(2, "Enter the program code."),
  documentCodes: z.object({
    soReport: text(60).optional(),
    cqiForm: text(60).optional(),
    cqiRevision: text(60).optional(),
    curriculumMap: text(60).optional(),
  }),
});

export const LOGO_MAX_BYTES = 512 * 1024;

/** Checks the real file signature, not the name or the browser's MIME type. Returns a data URL. */
export function logoToDataUrl(bytes: Uint8Array): Result<string> {
  if (bytes.length === 0) return { ok: false, error: "The logo file is empty." };
  if (bytes.length > LOGO_MAX_BYTES) return { ok: false, error: "The logo must be 512 KB or smaller." };
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => bytes[i] === b);
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (!png && !jpeg) return { ok: false, error: "The logo must be a PNG or JPEG image." };
  return { ok: true, value: `data:image/${png ? "png" : "jpeg"};base64,${Buffer.from(bytes).toString("base64")}` };
}

export async function saveSettings(
  db: DB,
  actorId: string,
  raw: unknown,
  logo?: { bytes: Uint8Array } | { remove: true },
): Promise<Result> {
  const p = settingsInput.safeParse(raw);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Invalid input." };
  let logoValue: string | null | undefined;
  if (logo && "remove" in logo) logoValue = null;
  else if (logo) {
    const l = logoToDataUrl(logo.bytes);
    if (!l.ok) return l;
    logoValue = l.value;
  }
  const values = { ...p.data, ...(logoValue !== undefined && { logo: logoValue }), updatedAt: new Date(), updatedBy: actorId };
  await db
    .insert(institutionSettings)
    .values({ id: 1, ...values })
    .onConflictDoUpdate({ target: institutionSettings.id, set: values });
  await writeAudit(db, {
    actorId,
    action: "settings.update",
    entity: "institution_settings",
    entityId: "1",
    meta: { ...p.data, logo: logoValue === undefined ? "unchanged" : logoValue === null ? "removed" : "replaced" },
  });
  return { ok: true, value: undefined };
}

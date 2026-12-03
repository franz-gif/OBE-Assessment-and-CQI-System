"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { LOGO_MAX_BYTES, saveSettings } from "@/server/settings";
import { requirePermission } from "@/lib/session";
import type { FormState } from "@/components/action-form";

const str = (d: FormData, k: string) => String(d.get(k) ?? "");

export async function saveSettingsAction(_: FormState, data: FormData): Promise<FormState> {
  const admin = await requirePermission("settings.manage");
  const file = data.get("logo");
  let logo: { bytes: Uint8Array } | { remove: true } | undefined;
  if (data.get("removeLogo") === "on") logo = { remove: true };
  else if (file instanceof File && file.size > 0) {
    if (file.size > LOGO_MAX_BYTES) return { error: "The logo must be 512 KB or smaller." };
    logo = { bytes: new Uint8Array(await file.arrayBuffer()) };
  }
  const r = await saveSettings(
    getDb(),
    admin.id,
    {
      institutionName: str(data, "institutionName"),
      campus: str(data, "campus"),
      college: str(data, "college"),
      department: str(data, "department"),
      programName: str(data, "programName"),
      programCode: str(data, "programCode"),
      documentCodes: {
        soReport: str(data, "soReport"),
        cqiForm: str(data, "cqiForm"),
        cqiRevision: str(data, "cqiRevision"),
        curriculumMap: str(data, "curriculumMap"),
      },
    },
    logo,
  );
  if (!r.ok) return { error: r.error };
  revalidatePath("/", "layout");
  return { message: "Settings saved." };
}

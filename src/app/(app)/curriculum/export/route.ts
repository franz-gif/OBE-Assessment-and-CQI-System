import { getDb } from "@/db";
import { getCurriculum } from "@/server/curriculum";
import { buildCurriculumMapDocx } from "@/server/curriculum-export";
import { getSettings } from "@/server/settings";
import { requirePermission } from "@/lib/session";

export async function GET() {
  await requirePermission("curriculum.view");
  const db = getDb();
  const [settings, cur] = await Promise.all([getSettings(db), getCurriculum(db)]);
  const buf = await buildCurriculumMapDocx(settings, cur);
  const name = `${settings.programCode} Curriculum Map.docx`.replace(/[^\w .-]/g, "");
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}

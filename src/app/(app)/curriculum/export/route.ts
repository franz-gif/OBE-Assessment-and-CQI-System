import { notFound } from "next/navigation";
import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { getCurriculum } from "@/server/curriculum";
import { buildCurriculumMapDocx } from "@/server/curriculum-export";
import { pickProgram } from "@/server/programs";
import { getSettings } from "@/server/settings";
import { commonOf, renderReport } from "@/server/templates";
import { curriculumMapData } from "@/lib/template-fields";
import { requirePermission } from "@/lib/session";

export async function GET(req: NextRequest) {
  const user = await requirePermission("curriculum.view");
  const db = getDb();
  const { program } = await pickProgram(db, req.nextUrl.searchParams.get("program") ?? undefined, user.programIds);
  if (!program) notFound();
  const [settings, cur] = await Promise.all([getSettings(db), getCurriculum(db, program.id)]);
  const { buf } = await renderReport(
    db,
    "curriculum_map",
    program.id,
    () => curriculumMapData(commonOf(settings, program, "", settings.documentCodes.curriculumMap), cur, program.printMapNames ? program.mapNames : []),
    () => buildCurriculumMapDocx(settings, program, cur),
  );
  const name = `${program.code} Curriculum Map.docx`.replace(/[^\w .-]/g, "");
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}

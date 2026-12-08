import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { writeAudit } from "@/server/audit";
import { planProgramId } from "@/server/plans";
import { reportView } from "@/server/reports";
import { getSettings } from "@/server/settings";
import { renderSoReport, reportFileName } from "@/server/so-report-docx";
import { requireUser } from "@/lib/session";
import { canSeeProgramResults } from "@/lib/roles";

export async function GET(_: Request, { params }: RouteContext<"/results/[id]/report/docx">) {
  const user = await requireUser();
  const db = getDb();
  const planId = Number((await params).id);
  const programId = await planProgramId(db, planId);
  if (programId === null || !canSeeProgramResults(user, programId)) notFound();
  const v = (await reportView(db, programId, planId))!;
  const { buf, templateId, templateError } = await renderSoReport(db, await getSettings(db), programId, v);
  await writeAudit(db, { actorId: user.id, action: "report.download", entity: "so_plan", entityId: String(planId), meta: { status: v.status, template: templateId, templateError: !!templateError } });
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="${reportFileName(v.data.program.code, v.data.so.number, v.data.term)}"`,
      "Cache-Control": "no-store",
    },
  });
}

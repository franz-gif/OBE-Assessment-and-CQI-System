import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { programs } from "@/db/schema";
import { writeAudit } from "@/server/audit";
import { coView } from "@/server/co";
import { buildCoReportDocx } from "@/server/co-report-docx";
import { getSettings } from "@/server/settings";
import { commonOf, renderReport } from "@/server/templates";
import { termLabel } from "@/server/terms";
import { coReportData } from "@/lib/template-fields";
import { requireStudentAccess } from "@/lib/session";

export async function GET(_: Request, { params }: RouteContext<"/sections/[id]/co/report">) {
  const { user, section: s } = await requireStudentAccess(Number((await params).id));
  const db = getDb();
  const [v, settings, program] = await Promise.all([coView(db, s), getSettings(db), db.query.programs.findFirst({ where: eq(programs.id, s.programId) })]);
  const input = {
    course: { code: s.course.code, title: s.course.title },
    section: s.name,
    faculty: s.facultyName ?? "",
    passing: s.coPassing,
    target: s.coTarget,
    result: v.result,
    analysis: s.coAnalysis || v.summary.join("\n"),
    actions: s.coActions,
  };
  const common = commonOf(settings, program!, termLabel(s.term));
  const { buf, templateId } = await renderReport(
    db,
    "co_report",
    s.programId,
    () => coReportData(common, input, { proposed: false }),
    () => buildCoReportDocx(coReportData(common, input, { proposed: true })),
  );
  // The report lists names: its download is audited (no names or scores in the entry).
  await writeAudit(db, { actorId: user.id, action: "co.report.download", entity: "section", entityId: String(s.id), meta: { template: templateId } });
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="${`${s.course.code} ${s.name} CO Assessment Report.docx`.replace(/[^\w .-]/g, "")}"`,
      "Cache-Control": "no-store",
    },
  });
}

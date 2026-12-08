import JSZip from "jszip";
import { notFound } from "next/navigation";
import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { writeAudit } from "@/server/audit";
import { planOverview } from "@/server/plans";
import { pickProgram } from "@/server/programs";
import { reportView } from "@/server/reports";
import { getSettings } from "@/server/settings";
import { buildSoReportDocx, reportFileName } from "@/server/so-report-docx";
import { pickTerm, termLabel } from "@/server/terms";
import { requireUser } from "@/lib/session";
import { canSeeProgramResults } from "@/lib/roles";

/** Every SO report of a program and term (each as its current status: approved ones from their snapshot). */
export async function GET(req: NextRequest) {
  const user = await requireUser();
  const db = getDb();
  const sp = req.nextUrl.searchParams;
  const { program } = await pickProgram(db, sp.get("program") ?? undefined, user.programIds);
  const { term } = await pickTerm(db, sp.get("term") ?? undefined);
  if (!program || !term || !canSeeProgramResults(user, program.id)) notFound();
  const settings = await getSettings(db);
  const zip = new JSZip();
  let count = 0;
  for (const { plan } of await planOverview(db, program.id, term.id)) {
    if (!plan) continue;
    const v = (await reportView(db, program.id, plan.id))!;
    if (!v.data.sources.length) continue;
    zip.file(reportFileName(program.code, v.data.so.number, v.data.term), await buildSoReportDocx(settings, v.report, v.exportNarratives, { draft: v.status !== "approved" }));
    count++;
  }
  if (!count) return new Response("No SO plan with sources in this term.", { status: 404 });
  await writeAudit(db, { actorId: user.id, action: "report.download_all", entity: "program", entityId: String(program.id), meta: { term: term.id, reports: count } });
  const name = `${program.code} SO Assessment Reports ${termLabel(term)}.zip`.replace(/[^\w .-]/g, "");
  return new Response(new Uint8Array(await zip.generateAsync({ type: "uint8array" })), {
    headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
  });
}

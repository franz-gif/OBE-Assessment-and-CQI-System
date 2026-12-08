import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { programs, terms } from "@/db/schema";
import { writeAudit } from "@/server/audit";
import { cqiAccess, cqiPeople, getCqi } from "@/server/cqi";
import { buildCqiDocx } from "@/server/cqi-docx";
import { getSettings } from "@/server/settings";
import { commonOf, renderReport } from "@/server/templates";
import { termLabel } from "@/server/terms";
import { cqiData } from "@/lib/template-fields";
import { requirePermission } from "@/lib/session";

export async function GET(_: Request, { params }: RouteContext<"/cqi/[id]/docx">) {
  const user = await requirePermission("cqi.view");
  const db = getDb();
  const id = Number((await params).id);
  const item = Number.isInteger(id) ? await getCqi(db, id) : null;
  if (!item || !(await cqiAccess(db, user, item))) notFound();
  const [settings, people, program, term] = await Promise.all([
    getSettings(db),
    cqiPeople(db, item),
    db.query.programs.findFirst({ where: eq(programs.id, item.programId) }),
    db.query.terms.findFirst({ where: eq(terms.id, item.termId) }),
  ]);
  const { buf, templateId } = await renderReport(
    db,
    "cqi_form",
    item.programId,
    () => cqiData(commonOf(settings, program!, term ? termLabel(term) : "", settings.documentCodes.cqiForm), item, people, settings.documentCodes.cqiRevision ?? ""),
    () => buildCqiDocx(settings, item, people),
  );
  await writeAudit(db, { actorId: user.id, action: "cqi.download", entity: "cqi_item", entityId: String(id), meta: { template: templateId } });
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="CQI-Form-${id}.docx"`,
      "Cache-Control": "no-store",
    },
  });
}

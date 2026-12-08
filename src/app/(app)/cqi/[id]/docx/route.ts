import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { writeAudit } from "@/server/audit";
import { cqiAccess, cqiPeople, getCqi } from "@/server/cqi";
import { buildCqiDocx } from "@/server/cqi-docx";
import { getSettings } from "@/server/settings";
import { requirePermission } from "@/lib/session";

export async function GET(_: Request, { params }: RouteContext<"/cqi/[id]/docx">) {
  const user = await requirePermission("cqi.view");
  const db = getDb();
  const id = Number((await params).id);
  const item = Number.isInteger(id) ? await getCqi(db, id) : null;
  if (!item || !(await cqiAccess(db, user, item))) notFound();
  const buf = await buildCqiDocx(await getSettings(db), item, await cqiPeople(db, item));
  await writeAudit(db, { actorId: user.id, action: "cqi.download", entity: "cqi_item", entityId: String(id) });
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="CQI-Form-${id}.docx"`,
      "Cache-Control": "no-store",
    },
  });
}

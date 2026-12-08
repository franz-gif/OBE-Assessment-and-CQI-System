import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { cqiAccess, getCqi, getEvidenceFile } from "@/server/cqi";
import { requirePermission } from "@/lib/session";

export async function GET(_: Request, { params }: RouteContext<"/cqi/[id]/evidence/[eid]">) {
  const user = await requirePermission("cqi.view");
  const db = getDb();
  const p = await params;
  const item = await getCqi(db, Number(p.id) || 0);
  if (!item || !(await cqiAccess(db, user, item))) notFound();
  const f = await getEvidenceFile(db, item.id, Number(p.eid) || 0);
  if (!f) notFound();
  // Always a download with the sniffed type and nosniff: an uploaded file never renders as a page of this site.
  return new Response(new Uint8Array(f.data), {
    headers: {
      "Content-Type": f.mime,
      "Content-Disposition": `attachment; filename="${f.fileName.replace(/"/g, "")}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    },
  });
}

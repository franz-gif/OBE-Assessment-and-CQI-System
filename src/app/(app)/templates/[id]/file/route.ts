import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { canManageTemplates, getTemplate } from "@/server/templates";
import { requirePermission } from "@/lib/session";

export async function GET(_: Request, { params }: RouteContext<"/templates/[id]/file">) {
  const user = await requirePermission("templates.manage");
  const t = await getTemplate(getDb(), Number((await params).id) || 0);
  if (!t || !canManageTemplates(user, t.programId)) notFound();
  return new Response(new Uint8Array(t.data), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="${t.fileName.replace(/"/g, "")}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    },
  });
}

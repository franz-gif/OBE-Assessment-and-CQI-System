import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { canManageTemplates, fillTemplate, getTemplate, sampleData } from "@/server/templates";
import { requirePermission } from "@/lib/session";

/** The template filled with anonymized sample data, to check it before activating it. */
export async function GET(_: Request, { params }: RouteContext<"/templates/[id]/preview">) {
  const user = await requirePermission("templates.manage");
  const t = await getTemplate(getDb(), Number((await params).id) || 0);
  if (!t || !canManageTemplates(user, t.programId)) notFound();
  let buf: Buffer;
  try {
    buf = fillTemplate(t.data, sampleData(t.type));
  } catch (e) {
    console.error("template preview failed", t.id, e instanceof Error ? e.message : e);
    return new Response("This template could not be filled with the sample data. Check its loops in Word and upload it again.", { status: 422 });
  }
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="Preview v${t.version} ${t.fileName.replace(/"/g, "")}"`,
      "Cache-Control": "no-store",
    },
  });
}

import { notFound } from "next/navigation";
import { isTemplateType, sampleTemplate } from "@/server/templates";
import { TEMPLATE_LABELS } from "@/lib/template-fields";
import { requirePermission } from "@/lib/session";

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export async function GET(_: Request, { params }: RouteContext<"/templates/sample/[type]">) {
  await requirePermission("templates.manage");
  const { type } = await params;
  if (!isTemplateType(type)) notFound();
  return new Response(new Uint8Array(await sampleTemplate(type)), {
    headers: { "Content-Type": DOCX, "Content-Disposition": `attachment; filename="${TEMPLATE_LABELS[type]} sample template.docx"`, "Cache-Control": "no-store" },
  });
}

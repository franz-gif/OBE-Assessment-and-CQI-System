import { getDb } from "@/db";
import { buildScoreSheet } from "@/server/co";
import { requireStudentAccess } from "@/lib/session";

export async function GET(_: Request, { params }: RouteContext<"/sections/[id]/co/sheet">) {
  const { section: s } = await requireStudentAccess(Number((await params).id));
  const buf = await buildScoreSheet(`${s.course.code} – ${s.name} CO scores`, s.id, getDb());
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${`${s.course.code} ${s.name} CO scores.xlsx`.replace(/[^\w .-]/g, "")}"`,
      "Cache-Control": "no-store",
    },
  });
}

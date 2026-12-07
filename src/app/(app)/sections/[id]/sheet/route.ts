import { getDb } from "@/db";
import { writeAudit } from "@/server/audit";
import { buildRatingSheet, getRatings, sectionPis } from "@/server/ratings";
import { getRoster } from "@/server/sections";
import { termLabel } from "@/server/terms";
import { requireStudentAccess } from "@/lib/session";

/** The offline rating sheet: class list plus one column per PI, filled with the current ratings. */
export async function GET(_: Request, { params }: RouteContext<"/sections/[id]/sheet">) {
  const { user, section: s } = await requireStudentAccess(Number((await params).id));
  const db = getDb();
  const [roster, pis, current] = await Promise.all([getRoster(db, s.id), sectionPis(db, s), getRatings(db, s.id)]);
  const buf = await buildRatingSheet(`${s.course.code} – ${s.name} · ${termLabel(s.term)}`, roster, pis, current);
  await writeAudit(db, { actorId: user.id, action: "ratings.sheet_download", entity: "section", entityId: String(s.id), meta: { students: roster.length, pis: pis.length } });
  const name = `${s.course.code} ${s.name} ratings.xlsx`.replace(/[^\w .-]/g, "");
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}

import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/db";
import { getRatings, sectionPis } from "@/server/ratings";
import { getRoster } from "@/server/sections";
import { termLabel } from "@/server/terms";
import { requireStudentAccess } from "@/lib/session";
import { SCALE_LABELS, SCALE_MAX } from "@/lib/scale";
import { Badge, Button, buttonClass, Card, PageHeader } from "@/components/ui";
import { saveRatingsAction, submitRatingsAction } from "./actions";
import { RatingForm, RatingGrid } from "./rating-grid";

export const metadata: Metadata = { title: "Ratings" };

export default async function RatingsPage({ params }: PageProps<"/sections/[id]/ratings">) {
  const { section: s } = await requireStudentAccess(Number((await params).id));
  const db = getDb();
  const [roster, pis, current] = await Promise.all([getRoster(db, s.id), sectionPis(db, s), getRatings(db, s.id)]);
  const values = Object.fromEntries(current.map((r) => [`${r.studentId}:${r.piId}`, r.value]));
  const total = roster.length * pis.length;
  const submitted = !!s.submittedAt;

  return (
    <>
      <Link href={`/sections/${s.id}`} className="text-sm text-neutral-500 hover:text-neutral-900">← {s.course.code} – {s.name}</Link>
      <PageHeader
        title={`Ratings: ${s.course.code} – ${s.name}`}
        description={`${termLabel(s.term)} · ${current.length} of ${total} cells rated`}
        actions={submitted ? <Badge tone="accent">Submitted {s.submittedAt!.toLocaleDateString("en-PH")}</Badge> : <Badge tone="muted">Not submitted</Badge>}
      />
      {!pis.length ? (
        <Card>
          <p className="text-sm text-neutral-500">
            This section is not in any SO plan for {termLabel(s.term)}, so there is nothing to rate yet. The SO Chair adds {s.course.code} as a source under SO plans.
          </p>
        </Card>
      ) : !roster.length ? (
        <Card>
          <p className="text-sm text-neutral-500">
            No students yet. <Link href={`/sections/${s.id}/import`} className="underline">Import the class list</Link> first.
          </p>
        </Card>
      ) : (
        <div className="space-y-6">
          <Card
            title="Indicators"
            description={`Scale 1–${SCALE_MAX}: ${SCALE_LABELS.map((l, i) => `${i + 1} ${l}`).join(", ")}. Decimals such as 4.5 or 4.65 are allowed. Leave a cell blank if the student was not rated.`}
          >
            <ul className="space-y-1 text-sm">
              {pis.map((p) => (
                <li key={p.id}>
                  <span className="font-medium">{p.label}</span> <span className="text-neutral-600">{p.statement}</span>
                </li>
              ))}
            </ul>
            {!submitted && (
              <div className="mt-4 flex flex-wrap gap-2">
                <a href={`/sections/${s.id}/sheet`} className={buttonClass("secondary")}>Download rating sheet (.xlsx)</a>
                <Link href={`/sections/${s.id}/ratings/upload`} className={buttonClass("secondary")}>Upload filled sheet</Link>
              </div>
            )}
          </Card>

          {submitted ? (
            <RatingGrid students={roster} pis={pis} values={values} readOnly />
          ) : (
            <RatingForm action={saveRatingsAction.bind(null, s.id)} students={roster} pis={pis} values={values} />
          )}

          <Card
            title={submitted ? "Reopen" : "Submit"}
            description={
              submitted
                ? "Reopen the section to change ratings. Results already computed from them will change."
                : `Submit when every student is rated. ${total - current.length} cells are still blank. Submitted ratings are locked until reopened.`
            }
          >
            <form action={submitRatingsAction.bind(null, s.id, !submitted)}>
              <Button variant="secondary">{submitted ? "Reopen ratings" : "Submit ratings"}</Button>
            </form>
          </Card>
        </div>
      )}
    </>
  );
}

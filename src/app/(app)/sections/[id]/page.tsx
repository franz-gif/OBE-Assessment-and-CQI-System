import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { getCurriculum } from "@/server/curriculum";
import { listPrograms } from "@/server/programs";
import { getRoster, getSection, listFaculty, listSections } from "@/server/sections";
import { termLabel } from "@/server/terms";
import { requireUser } from "@/lib/session";
import { canInProgram, canSeeStudents } from "@/lib/roles";
import { ActionForm } from "@/components/action-form";
import { buttonClass, Card, Input, PageHeader } from "@/components/ui";
import { addStudentAction, deleteSectionAction, removeStudentAction, saveSectionAction } from "../actions";
import { SectionFields } from "../section-fields";

export const metadata: Metadata = { title: "Section" };

export default async function SectionPage({ params }: PageProps<"/sections/[id]">) {
  const user = await requireUser();
  const db = getDb();
  const s = await getSection(db, Number((await params).id));
  if (!s) notFound();
  const manage = canInProgram(user, "sections.manage", s.programId);
  const students = canSeeStudents(user, s);
  if (!manage && !students) notFound();

  const program = (await listPrograms(db)).find((p) => p.id === s.programId)!;
  const back = `/sections?program=${encodeURIComponent(program.code)}&term=${s.termId}`;
  const roster = students ? await getRoster(db, s.id) : null;
  const size = roster?.length ?? (await listSections(db, s.programId, s.termId)).find((x) => x.id === s.id)?.size ?? 0;

  return (
    <>
      <Link href={back} className="text-sm text-neutral-500 hover:text-neutral-900">← {program.code} sections</Link>
      <PageHeader
        title={`${s.course.code} – ${s.name}`}
        description={`${s.course.title} · ${termLabel(s.term)} · ${s.facultyName ?? "No faculty assigned"} · ${size} students`}
      />
      <div className="space-y-6">
        {roster ? (
          <Card
            title="Class list"
            description="Student number and name only (RA 10173). Import from Excel or CSV, or add students one at a time."
          >
            <div className="mb-4 flex flex-wrap gap-2">
              <Link href={`/sections/${s.id}/ratings`} className={buttonClass()}>Ratings{s.submittedAt ? " (submitted)" : ""}</Link>
              <Link href={`/sections/${s.id}/co`} className={buttonClass("secondary")}>CO assessment</Link>
              <Link href={`/sections/${s.id}/import`} className={buttonClass("secondary")}>Import class list</Link>
            </div>
            {roster.length > 0 && (
              <div className="mb-4 overflow-x-auto rounded-md border border-neutral-200">
                <table className="w-full text-sm">
                  <thead className="border-b border-neutral-200 text-left text-xs uppercase tracking-wide text-neutral-500">
                    <tr>
                      <th className="w-12 px-3 py-2 font-medium">No.</th>
                      <th className="px-3 py-2 font-medium">Student no.</th>
                      <th className="px-3 py-2 font-medium">Name</th>
                      <th className="px-3 py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {roster.map((r, i) => (
                      <tr key={r.id}>
                        <td className="px-3 py-1.5 tabular-nums text-neutral-500">{i + 1}</td>
                        <td className="px-3 py-1.5 font-mono text-xs">{r.studentNo}</td>
                        <td className="px-3 py-1.5">{r.name}</td>
                        <td className="px-3 py-1.5 text-right">
                          <form action={removeStudentAction.bind(null, s.id, r.id)}>
                            <button className="text-xs text-red-700 hover:underline" aria-label={`Remove ${r.name}`}>Remove</button>
                          </form>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <details>
              <summary className="cursor-pointer text-sm font-medium">Add a student</summary>
              <ActionForm action={addStudentAction.bind(null, s.id)} submitLabel="Add" variant="secondary" className="mt-2 grid gap-2 md:grid-cols-[10rem_1fr_auto]">
                <Input name="studentNo" placeholder="Student no." aria-label="Student number" required maxLength={30} />
                <Input name="name" placeholder="SURNAME, First M." aria-label="Name" required maxLength={150} />
              </ActionForm>
            </details>
          </Card>
        ) : (
          <Card title="Class list">
            <p className="text-sm text-neutral-500">
              {size} students. Only the section&apos;s faculty, the program&apos;s SO Chair and Program Chair, and the Dean can see the class list.
            </p>
          </Card>
        )}

        {manage && <ManageCards s={s} programId={program.id} back={back} />}
      </div>
    </>
  );
}

async function ManageCards({ s, programId, back }: { s: NonNullable<Awaited<ReturnType<typeof getSection>>>; programId: number; back: string }) {
  const db = getDb();
  const [{ courses }, faculty] = await Promise.all([getCurriculum(db, programId), listFaculty(db)]);
  return (
    <>
      <Card title="Section details">
        <ActionForm action={saveSectionAction.bind(null, programId, s.id)} submitLabel="Save" variant="secondary">
          <SectionFields courses={courses} faculty={faculty} termId={s.termId} s={s} />
        </ActionForm>
      </Card>
      <Card title="Delete section" description="Only a section with no students can be deleted.">
        <ActionForm action={deleteSectionAction.bind(null, programId, s.id, back)} submitLabel="Delete section" variant="danger">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="confirm" className="accent-neutral-900" /> I want to delete this section
          </label>
        </ActionForm>
      </Card>
    </>
  );
}

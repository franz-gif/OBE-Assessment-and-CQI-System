import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { listCos } from "@/server/co";
import { getCourse, getCurriculum } from "@/server/curriculum";
import { listPrograms } from "@/server/programs";
import { requireProgramPermission, requireUser } from "@/lib/session";
import { ActionForm } from "@/components/action-form";
import { Card, Input, PageHeader } from "@/components/ui";
import { CourseFields } from "../../course-fields";
import { deleteCoAction, deleteCourseAction, saveCoAction, saveCourseAction } from "../../actions";

export const metadata: Metadata = { title: "Edit course" };

export default async function EditCoursePage({ params }: PageProps<"/curriculum/courses/[id]">) {
  await requireUser();
  const db = getDb();
  const c = await getCourse(db, Number((await params).id));
  if (!c) notFound();
  await requireProgramPermission("curriculum.manage", c.programId);
  const program = (await listPrograms(db)).find((p) => p.id === c.programId)!;
  const { courses } = await getCurriculum(db, c.programId);
  const cos = await listCos(db, c.id);

  return (
    <>
      <PageHeader title={`${program.code} · ${c.code}`} description={c.title} />
      <div className="space-y-6">
        <Card>
          <ActionForm action={saveCourseAction.bind(null, program.id, program.code, c.id)} submitLabel="Save">
            <CourseFields c={c} groups={[...new Set(courses.map((x) => x.yearGroup))]} />
          </ActionForm>
        </Card>
        <Card title="Course outcomes" description="Used for CO assessment: faculty tag each assessment of a section to one of these.">
          <div className="space-y-3">
            {cos.map((co) => (
              <div key={co.id} className="flex flex-wrap items-start gap-2">
                <ActionForm action={saveCoAction.bind(null, c.id, co.id)} submitLabel="Save" variant="secondary" className="grid flex-1 gap-2 md:grid-cols-[6rem_1fr_auto]">
                  <Input name="code" defaultValue={co.code} aria-label="CO code" required maxLength={10} />
                  <Input name="statement" defaultValue={co.statement} aria-label={`${co.code} statement`} required maxLength={1000} />
                </ActionForm>
                <ActionForm action={deleteCoAction.bind(null, c.id, co.id)} submitLabel="Delete" variant="danger" className="space-y-2" />
              </div>
            ))}
            <ActionForm action={saveCoAction.bind(null, c.id, null)} submitLabel="Add CO" className="grid gap-2 md:grid-cols-[6rem_1fr_auto]">
              <Input name="code" defaultValue={`CO${cos.length + 1}`} aria-label="New CO code" required maxLength={10} />
              <Input name="statement" placeholder="Students will be able to…" aria-label="New CO statement" required maxLength={1000} />
            </ActionForm>
          </div>
        </Card>
        <Card title="Delete course" description="Removes the course and its marks on the map. This cannot be undone.">
          <ActionForm action={deleteCourseAction.bind(null, program.id, program.code, c.id)} submitLabel="Delete course" variant="danger">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="confirm" className="accent-neutral-900" /> I want to delete {c.code}
            </label>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}

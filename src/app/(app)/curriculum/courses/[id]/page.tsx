import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { getCourse, getCurriculum } from "@/server/curriculum";
import { listPrograms } from "@/server/programs";
import { requireProgramPermission, requireUser } from "@/lib/session";
import { ActionForm } from "@/components/action-form";
import { Card, PageHeader } from "@/components/ui";
import { CourseFields } from "../../course-fields";
import { deleteCourseAction, saveCourseAction } from "../../actions";

export const metadata: Metadata = { title: "Edit course" };

export default async function EditCoursePage({ params }: PageProps<"/curriculum/courses/[id]">) {
  await requireUser();
  const db = getDb();
  const c = await getCourse(db, Number((await params).id));
  if (!c) notFound();
  await requireProgramPermission("curriculum.manage", c.programId);
  const program = (await listPrograms(db)).find((p) => p.id === c.programId)!;
  const { courses } = await getCurriculum(db, c.programId);

  return (
    <>
      <PageHeader title={`${program.code} · ${c.code}`} description={c.title} />
      <div className="space-y-6">
        <Card>
          <ActionForm action={saveCourseAction.bind(null, program.id, program.code, c.id)} submitLabel="Save">
            <CourseFields c={c} groups={[...new Set(courses.map((x) => x.yearGroup))]} />
          </ActionForm>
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

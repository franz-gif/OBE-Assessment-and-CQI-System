import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { getCurriculum } from "@/server/curriculum";
import { requirePermission } from "@/lib/session";
import { ActionForm } from "@/components/action-form";
import { Card, PageHeader } from "@/components/ui";
import { CourseFields } from "../../course-fields";
import { deleteCourseAction, saveCourseAction } from "../../actions";

export const metadata: Metadata = { title: "Edit course" };

export default async function EditCoursePage({ params }: PageProps<"/curriculum/courses/[id]">) {
  await requirePermission("curriculum.manage");
  const id = Number((await params).id);
  const { courses } = await getCurriculum(getDb());
  const c = Number.isInteger(id) ? courses.find((x) => x.id === id) : undefined;
  if (!c) notFound();

  return (
    <>
      <PageHeader title={c.code} description={c.title} />
      <div className="space-y-6">
        <Card>
          <ActionForm action={saveCourseAction.bind(null, c.id)} submitLabel="Save">
            <CourseFields c={c} groups={[...new Set(courses.map((x) => x.yearGroup))]} />
          </ActionForm>
        </Card>
        <Card title="Delete course" description="Removes the course and its marks on the map. This cannot be undone.">
          <ActionForm action={deleteCourseAction.bind(null, c.id)} submitLabel="Delete course" variant="danger">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="confirm" className="accent-neutral-900" /> I want to delete {c.code}
            </label>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}

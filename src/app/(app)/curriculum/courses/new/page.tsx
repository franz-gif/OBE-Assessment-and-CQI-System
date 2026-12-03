import type { Metadata } from "next";
import { getDb } from "@/db";
import { getCurriculum } from "@/server/curriculum";
import { requirePermission } from "@/lib/session";
import { ActionForm } from "@/components/action-form";
import { Card, PageHeader } from "@/components/ui";
import { CourseFields } from "../../course-fields";
import { saveCourseAction } from "../../actions";

export const metadata: Metadata = { title: "Add course" };

export default async function NewCoursePage() {
  await requirePermission("curriculum.manage");
  const { courses } = await getCurriculum(getDb());
  return (
    <>
      <PageHeader title="Add course" description="Set its I/E/D marks on the map after saving." />
      <Card>
        <ActionForm action={saveCourseAction.bind(null, null)} submitLabel="Add course">
          <CourseFields groups={[...new Set(courses.map((c) => c.yearGroup))]} />
        </ActionForm>
      </Card>
    </>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { getCurriculum } from "@/server/curriculum";
import { pickProgram } from "@/server/programs";
import { requireProgramPermission, requireUser } from "@/lib/session";
import { ActionForm } from "@/components/action-form";
import { Card, PageHeader } from "@/components/ui";
import { CourseFields } from "../../course-fields";
import { saveCourseAction } from "../../actions";

export const metadata: Metadata = { title: "Add course" };

export default async function NewCoursePage({ searchParams }: PageProps<"/curriculum/courses/new">) {
  const user = await requireUser();
  const db = getDb();
  const { program } = await pickProgram(db, (await searchParams).program, user.programIds);
  if (!program) notFound();
  await requireProgramPermission("curriculum.manage", program.id);
  const { courses } = await getCurriculum(db, program.id);
  return (
    <>
      <PageHeader title={`Add course to ${program.code}`} description="Set its I/E/D marks on the map after saving." />
      <Card>
        <ActionForm action={saveCourseAction.bind(null, program.id, program.code, null)} submitLabel="Add course">
          <CourseFields groups={[...new Set(courses.map((c) => c.yearGroup))]} />
        </ActionForm>
      </Card>
    </>
  );
}

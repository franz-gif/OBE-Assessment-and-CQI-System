import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { getCurriculum } from "@/server/curriculum";
import { pickProgram } from "@/server/programs";
import { listFaculty } from "@/server/sections";
import { pickTerm, termLabel } from "@/server/terms";
import { requireProgramPermission, requireUser } from "@/lib/session";
import { ActionForm } from "@/components/action-form";
import { Card, PageHeader } from "@/components/ui";
import { saveSectionAction } from "../actions";
import { SectionFields } from "../section-fields";

export const metadata: Metadata = { title: "Add section" };

export default async function NewSectionPage({ searchParams }: PageProps<"/sections/new">) {
  const user = await requireUser();
  const db = getDb();
  const sp = await searchParams;
  const { program } = await pickProgram(db, sp.program, user.programIds);
  const { term } = await pickTerm(db, sp.term);
  if (!program || !term) notFound();
  await requireProgramPermission("sections.manage", program.id);
  const [{ courses }, faculty] = await Promise.all([getCurriculum(db, program.id), listFaculty(db)]);
  return (
    <>
      <PageHeader title={`Add ${program.code} section`} description={termLabel(term)} />
      <Card className="max-w-xl">
        <ActionForm action={saveSectionAction.bind(null, program.id, null)} submitLabel="Add section">
          <SectionFields courses={courses} faculty={faculty} termId={term.id} />
        </ActionForm>
      </Card>
    </>
  );
}

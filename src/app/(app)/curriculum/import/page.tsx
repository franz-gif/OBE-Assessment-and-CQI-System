import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { pickProgram } from "@/server/programs";
import { requireProgramPermission, requireUser } from "@/lib/session";
import { PageHeader } from "@/components/ui";
import { ImportForm } from "./import-form";

export const metadata: Metadata = { title: "Import curriculum map" };

export default async function ImportPage({ searchParams }: PageProps<"/curriculum/import">) {
  const user = await requireUser();
  const { program } = await pickProgram(getDb(), (await searchParams).program, user.programIds);
  if (!program) notFound();
  await requireProgramPermission("curriculum.manage", program.id);
  return (
    <>
      <PageHeader
        title={`Import ${program.code} curriculum map`}
        description="Upload the curriculum map DOCX. You will see what was found before anything is saved."
      />
      <ImportForm programId={program.id} programCode={program.code} />
    </>
  );
}

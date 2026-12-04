import type { Metadata } from "next";
import { requireStudentAccess } from "@/lib/session";
import { PageHeader } from "@/components/ui";
import { RosterImportForm } from "./roster-import-form";

export const metadata: Metadata = { title: "Import class list" };

export default async function RosterImportPage({ params }: PageProps<"/sections/[id]/import">) {
  const { section } = await requireStudentAccess(Number((await params).id));
  return (
    <>
      <PageHeader
        title={`Import class list: ${section.course.code} – ${section.name}`}
        description='Excel (.xlsx, first sheet) or CSV with a "Student No." column and a "Name" column (or "Last Name" and "First Name"). Title rows above the header are fine. The file is read and not kept.'
      />
      <RosterImportForm sectionId={section.id} />
    </>
  );
}

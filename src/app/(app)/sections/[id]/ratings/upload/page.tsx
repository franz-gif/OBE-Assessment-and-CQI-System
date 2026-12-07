import type { Metadata } from "next";
import Link from "next/link";
import { requireStudentAccess } from "@/lib/session";
import { PageHeader } from "@/components/ui";
import { RatingUploadForm } from "./rating-upload-form";

export const metadata: Metadata = { title: "Upload ratings" };

export default async function RatingUploadPage({ params }: PageProps<"/sections/[id]/ratings/upload">) {
  const { section } = await requireStudentAccess(Number((await params).id));
  return (
    <>
      <Link href={`/sections/${section.id}/ratings`} className="text-sm text-neutral-500 hover:text-neutral-900">← Ratings</Link>
      <PageHeader
        title={`Upload ratings: ${section.course.code} – ${section.name}`}
        description='The downloaded rating sheet, or any .xlsx/.csv with a "Student No." column and one column per indicator. Rows are matched by student number. The file is read and not kept.'
      />
      <RatingUploadForm sectionId={section.id} />
    </>
  );
}

import type { Metadata } from "next";
import { requirePermission } from "@/lib/session";
import { PageHeader } from "@/components/ui";
import { ImportForm } from "./import-form";

export const metadata: Metadata = { title: "Import curriculum map" };

export default async function ImportPage() {
  await requirePermission("curriculum.manage");
  return (
    <>
      <PageHeader
        title="Import curriculum map"
        description="Upload the curriculum map DOCX. You will see what was found before anything is saved."
      />
      <ImportForm />
    </>
  );
}

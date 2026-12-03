import type { Metadata } from "next";
import { getDb } from "@/db";
import { listPrograms } from "@/server/programs";
import { requirePermission } from "@/lib/session";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Input, PageHeader } from "@/components/ui";
import { saveProgramAction } from "./actions";

export const metadata: Metadata = { title: "Programs" };

function ProgramFields({ p }: { p?: { code: string; name: string; department: string } }) {
  return (
    <div className="grid gap-3 md:grid-cols-[8rem_1fr_1fr]">
      <Field label="Code">
        <Input name="code" defaultValue={p?.code} placeholder="BSCS" required />
      </Field>
      <Field label="Program name">
        <Input name="name" defaultValue={p?.name} placeholder="Bachelor of Science in Computer Science" required />
      </Field>
      <Field label="Department">
        <Input name="department" defaultValue={p?.department} placeholder="Computer Science" />
      </Field>
    </div>
  );
}

export default async function ProgramsPage() {
  await requirePermission("programs.manage");
  const programs = await listPrograms(getDb());
  return (
    <>
      <PageHeader
        title="Programs"
        description="Each program has its own Student Outcomes, PIs and curriculum map. Program Chairs edit only the programs assigned to them under Users."
      />
      <div className="space-y-4">
        {programs.map((p) => (
          <Card key={p.id}>
            <ActionForm action={saveProgramAction.bind(null, p.id)} submitLabel="Save" variant="secondary" className="space-y-3">
              <ProgramFields p={p} />
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="active" defaultChecked={p.active} className="accent-neutral-900" />
                Active (inactive programs are hidden from the program tabs)
              </label>
            </ActionForm>
          </Card>
        ))}
        <Card title="Add a program">
          <ActionForm action={saveProgramAction.bind(null, null)} submitLabel="Add program" className="space-y-3">
            <ProgramFields />
          </ActionForm>
        </Card>
      </div>
    </>
  );
}

import type { Metadata } from "next";
import { getDb } from "@/db";
import { SEMESTERS } from "@/db/schema";
import { listTerms, type Term } from "@/server/terms";
import { requirePermission } from "@/lib/session";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, Field, Input, inputClass, PageHeader } from "@/components/ui";
import { saveTermAction } from "./actions";

export const metadata: Metadata = { title: "Terms" };

function TermFields({ t }: { t?: Term }) {
  return (
    <div className="grid gap-3 md:grid-cols-[12rem_10rem_auto] md:items-end">
      <Field label="Semester">
        <select name="semester" defaultValue={t?.semester ?? "1st Semester"} className={inputClass}>
          {SEMESTERS.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </Field>
      <Field label="School year">
        <Input name="schoolYear" defaultValue={t?.schoolYear} placeholder="2026-2027" required />
      </Field>
      <label className="flex h-9 items-center gap-2 text-sm">
        <input type="checkbox" name="isCurrent" defaultChecked={t?.isCurrent} className="accent-neutral-900" /> Current term
      </label>
    </div>
  );
}

export default async function TermsPage() {
  await requirePermission("terms.manage");
  const terms = await listTerms(getDb());
  return (
    <>
      <PageHeader title="Terms" description="College-wide. The current term opens by default on Sections and SO plans." />
      <div className="space-y-4">
        {terms.map((t) => (
          <Card key={t.id}>
            {t.isCurrent && <div className="mb-3"><Badge tone="accent">Current</Badge></div>}
            <ActionForm action={saveTermAction.bind(null, t.id)} submitLabel="Save" variant="secondary" className="space-y-3">
              <TermFields t={t} />
            </ActionForm>
          </Card>
        ))}
        <Card title="Add a term">
          <ActionForm action={saveTermAction.bind(null, null)} submitLabel="Add term" className="space-y-3">
            <TermFields />
          </ActionForm>
        </Card>
      </div>
    </>
  );
}

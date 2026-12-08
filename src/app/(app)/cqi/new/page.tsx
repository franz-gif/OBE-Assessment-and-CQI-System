import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { pickProgram } from "@/server/programs";
import { pickTerm, termLabel } from "@/server/terms";
import { requirePermission } from "@/lib/session";
import { canSeeProgramResults } from "@/lib/roles";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Input, PageHeader } from "@/components/ui";
import { createAction } from "../actions";
import { CqiFields } from "../fields";

export const metadata: Metadata = { title: "New CQI item" };

export default async function NewCqiPage({ searchParams }: PageProps<"/cqi/new">) {
  const user = await requirePermission("cqi.view");
  const db = getDb();
  const sp = await searchParams;
  const { program } = await pickProgram(db, sp.program, user.programIds);
  const { term } = await pickTerm(db, sp.term);
  if (!program || !term || !canSeeProgramResults(user, program.id)) notFound();

  return (
    <>
      <Link href={`/cqi?program=${encodeURIComponent(program.code)}&term=${term.id}`} className="text-sm text-neutral-500 hover:text-neutral-900">← CQI items</Link>
      <PageHeader title="New CQI item" description={`${program.code} · ${termLabel(term)}. For improvements from other sources: competitions, accreditation, the advisory board, benchmarking, linkages and others.`} />
      <Card>
        <ActionForm action={createAction.bind(null, program.id, term.id)} submitLabel="Create">
          <Field label="Title" hint="A short name for the list, e.g. Advisory Board: add cloud computing topics.">
            <Input name="title" required minLength={3} maxLength={200} />
          </Field>
          <CqiFields item={{ targetDate: "" }} />
        </ActionForm>
      </Card>
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/db";
import { CQI_ACTION_LABELS, CQI_STATUS_LABELS, itemsForFaculty, listCqi } from "@/server/cqi";
import { pickProgram } from "@/server/programs";
import { pickTerm, termLabel } from "@/server/terms";
import { requirePermission } from "@/lib/session";
import { canSeeProgramResults } from "@/lib/roles";
import { ActionForm } from "@/components/action-form";
import { NoTerms, ProgramTabs, TermPicker } from "@/components/program-tabs";
import { Badge, buttonClass, PageHeader, Table, Td } from "@/components/ui";
import { generateAction } from "./actions";

export const metadata: Metadata = { title: "CQI" };

export default async function CqiPage({ searchParams }: PageProps<"/cqi">) {
  const user = await requirePermission("cqi.view");
  const db = getDb();
  const sp = await searchParams;
  const picked = await pickProgram(db, sp.program, user.programIds);
  const program = picked.program;
  if (!program) return <p className="rounded-lg border border-neutral-200 bg-white p-5 text-sm text-neutral-500">No programs yet.</p>;
  const { all: terms, term } = await pickTerm(db, sp.term);
  if (!term) return <NoTerms canAdd={false} />;
  const manage = canSeeProgramResults(user, program.id);
  // Faculty see only the items of the courses they teach in the term.
  const items = manage ? await listCqi(db, program.id, term.id) : await itemsForFaculty(db, user.id, program.id, term.id);
  const q = `?program=${encodeURIComponent(program.code)}&term=${term.id}`;

  return (
    <>
      <ProgramTabs programs={picked.all} current={program.id} path="/cqi" query={`&term=${term.id}`} />
      <TermPicker terms={terms.map((t) => ({ id: t.id, label: termLabel(t) }))} current={term.id} path="/cqi" programCode={program.code} />
      <PageHeader
        title={`${program.code} CQI items`}
        description={`${termLabel(term)}. Prepared → Endorsed → Recommended → Approved → Implemented → Evaluated.${manage ? "" : " You see the items of the courses you teach."}`}
      />
      <div className="mb-4 flex flex-wrap items-start gap-2">
        {manage && (
          <>
            <ActionForm action={generateAction.bind(null, program.id, term.id)} submitLabel="Create items from the SO results" className="space-y-2" />
            <Link href={`/cqi/new${q}`} className={buttonClass("secondary")}>New CQI item</Link>
          </>
        )}
        {items.length > 0 && <Link href={`/print/cqi-summary${q}`} target="_blank" className={buttonClass("secondary")}>Summary list (print / PDF)</Link>}
      </div>
      {items.length ? (
        <Table head={["#", "Item", "Status", "Target date", ""]}>
          {items.map((i, n) => (
            <tr key={i.id}>
              <Td className="tabular-nums text-neutral-500">{n + 1}</Td>
              <Td>
                {i.title}
                {i.draftedBy && <span className="ml-2"><Badge tone="accent">Demo draft – review required</Badge></span>}
              </Td>
              <Td>
                <Badge tone={i.status === "evaluated" ? "neutral" : "muted"}>{CQI_STATUS_LABELS[i.status]}</Badge>
                {i.recommendedAction && i.status === "recommended" && <span className="ml-1 text-xs text-neutral-500">{CQI_ACTION_LABELS[i.recommendedAction]}</span>}
                {i.status === "evaluated" && <span className="ml-1 text-xs text-neutral-500">{i.effective ? "Effective" : "Not effective"}</span>}
              </Td>
              <Td className="text-neutral-600">{i.targetDate || "—"}</Td>
              <Td><Link href={`/cqi/${i.id}`} className="underline underline-offset-2">Open</Link></Td>
            </tr>
          ))}
        </Table>
      ) : (
        <p className="rounded-lg border border-neutral-200 bg-white p-5 text-sm text-neutral-500">No CQI items for this term yet.</p>
      )}
    </>
  );
}

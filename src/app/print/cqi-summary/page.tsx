import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { CQI_ACTION_LABELS, CQI_SOURCE_LABELS, CQI_STATUS_LABELS, itemsForFaculty, listCqi } from "@/server/cqi";
import { pickProgram } from "@/server/programs";
import { getSettings } from "@/server/settings";
import { pickTerm, termLabel } from "@/server/terms";
import { requirePermission } from "@/lib/session";
import { canSeeProgramResults } from "@/lib/roles";

export const metadata: Metadata = { title: "CQI summary" };

/** The term's CQI items as one printable list (save as PDF). Faculty get the items of their own courses only. */
export default async function PrintCqiSummary({ searchParams }: PageProps<"/print/cqi-summary">) {
  const user = await requirePermission("cqi.view");
  const db = getDb();
  const sp = await searchParams;
  const { program } = await pickProgram(db, sp.program, user.programIds);
  const { term } = await pickTerm(db, sp.term);
  if (!program || !term) notFound();
  const items = canSeeProgramResults(user, program.id) ? await listCqi(db, program.id, term.id) : await itemsForFaculty(db, user.id, program.id, term.id);
  const s = await getSettings(db);
  const status = (i: (typeof items)[number]) =>
    i.status === "evaluated" ? `Evaluated: ${i.effective ? "Effective" : "Not effective"}` : i.status === "recommended" && i.recommendedAction ? `Recommended ${CQI_ACTION_LABELS[i.recommendedAction]}` : CQI_STATUS_LABELS[i.status];

  return (
    <div className="mx-auto max-w-[10in] bg-white p-6 font-[Arial] text-[9pt] leading-snug text-black print:p-0">
      <style>{`@page { size: letter landscape; margin: 0.5in; } @media print { body { background: white; } }`}</style>
      <p className="text-center text-[11pt] font-bold">{`${s.institutionName}${s.campus ? ` – ${s.campus}` : ""}`.toUpperCase()}</p>
      <p className="text-center">{s.college}</p>
      <p className="mb-3 text-center text-[11pt] font-bold">CQI Summary · {program.code} · {termLabel(term)}</p>
      <table className="w-full border-collapse [&_td]:border [&_td]:border-black [&_td]:px-1 [&_td]:py-0.5 [&_td]:align-top [&_th]:border [&_th]:border-black [&_th]:bg-[#D9E2F3] [&_th]:px-1">
        <thead>
          <tr><th>#</th><th>Item</th><th>Source</th><th>Particulars</th><th>Target date</th><th>Responsible</th><th>Status</th></tr>
        </thead>
        <tbody>
          {items.map((i, n) => (
            <tr key={i.id} className="break-inside-avoid">
              <td>{n + 1}</td>
              <td>{i.title}</td>
              <td>{i.sources.map((x) => (x === "others" && i.othersSpecify ? i.othersSpecify : CQI_SOURCE_LABELS[x])).join(", ")}</td>
              <td className="whitespace-pre-wrap">{i.particulars}{i.draftedBy && <em className="block text-red-700">Demo draft – review required</em>}</td>
              <td>{i.targetDate}</td>
              <td>{i.responsible}</td>
              <td>{status(i)}</td>
            </tr>
          ))}
          {!items.length && <tr><td colSpan={7} className="text-center">No CQI items.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

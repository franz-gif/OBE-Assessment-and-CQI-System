import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { getDb } from "@/db";
import { CQI_SOURCES } from "@/db/schema";
import { CQI_ACTION_LABELS, CQI_SOURCE_LABELS, cqiAccess, cqiPeople, getCqi } from "@/server/cqi";
import { getSettings } from "@/server/settings";
import { requirePermission } from "@/lib/session";

export const metadata: Metadata = { title: "CQI Form" };

// The CQI Form (TIP-QA-016) as a printable page, same fields as the DOCX: the browser's "Save as PDF" gives the PDF.
const box = (on: boolean) => (on ? "☑" : "☐");
const C = ({ children, span = 12, className = "" }: { children?: ReactNode; span?: number; className?: string }) => (
  <td colSpan={span} className={`border border-black px-1.5 py-1 align-top ${className}`}>{children}</td>
);
const Lines = ({ text }: { text: string }) => <div className="whitespace-pre-wrap">{text}</div>;

export default async function PrintCqi({ params }: PageProps<"/print/cqi/[id]">) {
  const user = await requirePermission("cqi.view");
  const db = getDb();
  const id = Number((await params).id);
  const item = Number.isInteger(id) ? await getCqi(db, id) : null;
  if (!item || !(await cqiAccess(db, user, item))) notFound();
  const s = await getSettings(db);
  const p = await cqiPeople(db, item);
  const sig = (label: string, name: string, sub: string) => (
    <>
      <b>{label}</b>
      <p className="mt-6 text-center font-bold">{name || " "}</p>
      <p className="text-center text-[7pt]">{sub}</p>
    </>
  );

  return (
    <div className="mx-auto max-w-[7.5in] bg-white p-6 font-[Arial] text-[9pt] leading-snug text-black print:p-0">
      <style>{`@page { size: letter; margin: 0.5in; } @media print { body { background: white; } }`}</style>
      <div className="flex justify-between text-[8pt]">
        <span>{`${s.institutionName}${s.campus ? ` – ${s.campus}` : ""}`}</span>
        <span>{s.documentCodes.cqiForm ?? ""}</span>
      </div>
      <table className="mt-2 w-full table-fixed border-collapse">
        <colgroup>{Array.from({ length: 12 }, (_, i) => <col key={i} />)}</colgroup>
        <tbody>
          <tr><C className="text-center text-[11pt] font-bold">CONTINUOUS QUALITY IMPROVEMENT (CQI) FORM</C></tr>
          <tr><C className="font-bold">SOURCE OF IMPROVEMENT</C></tr>
          <tr>
            <C>
              <div className="grid grid-cols-3 gap-x-2">
                {CQI_SOURCES.map((k) => (
                  <span key={k}>
                    {box(item.sources.includes(k))} {k === "others" ? <>Others (specify) <b>{item.othersSpecify || "____________"}</b></> : CQI_SOURCE_LABELS[k]}
                  </span>
                ))}
              </div>
            </C>
          </tr>
          <tr><C className="text-[8pt] italic">Please check and attach a summary report on the assessment and evaluation conducted.</C></tr>
          <tr><C className="bg-[#D9D9D9] text-center font-bold uppercase">Current State/Condition/Practice</C></tr>
          <tr><C className="h-[1in]"><Lines text={item.currentState} /></C></tr>
          <tr><C className="bg-[#D9D9D9] text-center font-bold uppercase">Recommended Improvement</C></tr>
          <tr className="text-center font-bold">
            <C span={3}>Particulars</C><C span={2}>Needed Resource/s (if any)</C><C span={2}>Implementation Target Date</C><C span={2}>Responsible</C><C span={3}>Expected Outcome/Benefits</C>
          </tr>
          <tr className="h-[2.5in]">
            <C span={3}><Lines text={item.particulars} /></C>
            <C span={2}><Lines text={item.neededResources} /></C>
            <C span={2}><Lines text={item.targetDate} /></C>
            <C span={2}><Lines text={item.responsible} /></C>
            <C span={3}><Lines text={item.expectedOutcome} /></C>
          </tr>
          <tr>
            <C span={3}>{sig("Prepared by:", p.preparedBy, "Signature over Printed Name")}</C>
            <C span={3}><b>Date:</b> {item.preparedAt.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}</C>
            <C span={3}>{sig("Endorsed by:", p.endorsedBy, "Department/Office Head")}</C>
            <C span={3}><b>Date:</b> {item.endorsedAt?.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}</C>
          </tr>
          <tr>
            <C>
              {(Object.keys(CQI_ACTION_LABELS) as (keyof typeof CQI_ACTION_LABELS)[]).map((a) => (
                <span key={a} className="mr-6">{box(item.recommendedAction === a)} {CQI_ACTION_LABELS[a]}</span>
              ))}
            </C>
          </tr>
          <tr>
            <C span={4}>{sig("Recommended by:", p.recommendedBy, "Immediate Superior of Department Head")}</C>
            <C span={4}>{sig("Approved by:", p.approvedBy, "Signature over Printed Name")}</C>
            <C span={4}><b>Date:</b> {item.approvedAt?.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}</C>
          </tr>
        </tbody>
      </table>
      <p className="mt-1 text-right text-[8pt]">Revision Status / Date: {s.documentCodes.cqiRevision ?? ""}</p>
    </div>
  );
}

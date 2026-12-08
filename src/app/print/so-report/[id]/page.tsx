import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { getDb } from "@/db";
import { planProgramId } from "@/server/plans";
import { reportView } from "@/server/reports";
import { getSettings } from "@/server/settings";
import { requireUser } from "@/lib/session";
import { canSeeProgramResults } from "@/lib/roles";

export const metadata: Metadata = { title: "SO Assessment Report" };

// The report as a printable page (Letter, 0.75 in margins): the browser's "Save as PDF" gives the PDF.
// Same model as the DOCX (src/lib/so-report.ts), so the numbers and wording are identical.
const FILL = { head: "#D9E2F3", group: "#EDEDED", summary: "#F2F2F2", unsat: "#FCE4D6" };
const Label = ({ text }: { text: string }) => {
  const i = text.indexOf(": ");
  return i < 0 ? <>{text}</> : <><b>{text.slice(0, i + 1)}</b>{text.slice(i + 1)}</>;
};
const T = ({ children }: { children: ReactNode }) => <table className="my-2 w-full border-collapse text-[8pt] [&_td]:border [&_td]:border-black [&_td]:px-1 [&_td]:py-0.5 [&_th]:border [&_th]:border-black [&_th]:px-1 [&_th]:py-0.5">{children}</table>;

export default async function PrintReport({ params }: PageProps<"/print/so-report/[id]">) {
  const user = await requireUser();
  const db = getDb();
  const planId = Number((await params).id);
  const programId = await planProgramId(db, planId);
  if (programId === null || !canSeeProgramResults(user, programId)) notFound();
  const v = (await reportView(db, programId, planId))!;
  const s = await getSettings(db);
  const rep = v.report;
  const n = v.exportNarratives;
  const cqi = [...n.cqiActions, ...rep.exclusions];

  return (
    <div className="mx-auto max-w-[7in] bg-white p-6 font-[Arial] text-[10pt] leading-snug text-black print:p-0">
      <style>{`@page { size: letter; margin: 0.75in; } @media print { body { background: white; } }`}</style>
      {v.status !== "approved" && <p className="text-center text-[8pt] text-red-700 italic">DRAFT – not yet approved</p>}
      <p className="text-center text-[12pt] font-bold">{`${s.institutionName}${s.campus ? ` – ${s.campus}` : ""}`.toUpperCase()}</p>
      <p className="text-center">{`${s.college}${rep.department ? ` – ${rep.department}` : ""}`}</p>
      <p className="mb-4 text-center text-[11pt] font-bold">Summary Result of Student Assessment</p>

      {rep.blocks.map((b) => (
        <section key={b.key} className="mb-6">
          {b.lines.map((l, i) => <p key={i}><Label text={l} /></p>)}
          <T>
            <thead style={{ background: FILL.head }}>
              <tr><th rowSpan={2} className="text-left">Students</th><th colSpan={b.pis.length}>Performance Indicators</th></tr>
              <tr>{b.pis.map((p, j) => <th key={j}>{p}</th>)}</tr>
            </thead>
            <tbody>
              {b.rows.map((r, i) =>
                "group" in r ? (
                  <tr key={i} style={{ background: FILL.group }}><td colSpan={b.pis.length + 1} className="font-bold">{r.group}</td></tr>
                ) : (
                  <tr key={i} className="break-inside-avoid">
                    <td>{r.no}. {r.name}</td>
                    {r.ratings.map((x, j) => <td key={j} className="text-center" style={r.unsat[j] ? { background: FILL.unsat } : undefined}>{x}</td>)}
                  </tr>
                ),
              )}
              {["Actual no. of students who were assessed for a given PI (n)", "Actual no. of students who got a satisfactory rating and higher (P)", "Percentage of students who got a satisfactory rating and higher (P/n)", "Mean rating (6-point scale)", "Mean rating (% of maximum score)"].map((l, i) => (
                <tr key={l} className="font-bold" style={{ background: FILL.summary }}><td>{l}</td>{b.summary[i].map((x, j) => <td key={j} className="text-center">{x}</td>)}</tr>
              ))}
            </tbody>
          </T>
          {b.parts.map((p, i) => (
            <div key={i} className="mt-3 text-justify">
              <p className="font-bold">{p.heading}</p>
              <p>{p.intro}</p>
              {p.piList.map((t, j) => <p key={j}>{t}</p>)}
              {p.piParagraphs.map((t, j) => <p key={j} className="mt-1">{t}</p>)}
            </div>
          ))}
          {n.conclusions[b.key] && <p className="mt-1 text-justify">{n.conclusions[b.key]}</p>}
        </section>
      ))}

      <section className="break-before-page">
        <p className="text-center text-[11pt] font-bold">Calculation of Degree of Attainment of Student Outcomes</p>
        <p className="text-center text-[11pt] font-bold">{rep.term}</p>
        <p className="mb-2"><Label text={`Student Outcome (${rep.so.number}): ${rep.so.statement}`} /></p>
        <T>
          <thead style={{ background: FILL.head }}><tr>{["Sources of Data", "Actual Class Size (N)", "Level of Importance (Xᵢ)", "Actual no. of students who were assessed for a given PI (nᵢ)", "Virtual Class Size (nᵢXᵢ)"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>
            {rep.table1.map((r, i) =>
              r.length === 2 ? (
                <tr key={i} className="font-bold" style={{ background: FILL.summary }}><td colSpan={4}>{r[0]}</td><td className="text-center">{r[1]}</td></tr>
              ) : (
                <tr key={i}>{r.map((x, j) => <td key={j} className={j ? "text-center" : ""}>{x}</td>)}</tr>
              ),
            )}
          </tbody>
        </T>
        {rep.piTables.map((t) => (
          <T key={t.label}>
            <thead style={{ background: FILL.head }}><tr>{[t.label, "Performance Indicator", "Weight (Wᵢⱼ)", "Actual no. of students who were assessed for a given PI (n)", "Actual no. of students who got satisfactory rating and higher (P)"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>{t.rows.map((r, i) => <tr key={i}>{r.map((x, j) => <td key={j} className={j ? "text-center" : ""}>{x}</td>)}</tr>)}</tbody>
          </T>
        ))}
        <p className="mt-3 font-bold">Formula:</p>
        <p>{rep.formula}</p>
        <p className="font-bold">Solution:</p>
        {rep.solution.map((l, i) => <p key={i}>{l}</p>)}
        <p className="mt-3 text-justify"><Label text={rep.supportingMeasure} /></p>
        <p className="mt-3 font-bold">{rep.comparisonTitle}</p>
        <T>
          <thead style={{ background: FILL.head }}>
            <tr><th className="text-left">Comparison Item</th>{rep.comparisonHead.slice(1).map((h, i) => <th key={i} colSpan={2}>{h}</th>)}</tr>
            <tr><th />{rep.comparisonHead.slice(1).flatMap((_, i) => [<th key={`a${i}`}>% Satisfactory</th>, <th key={`b${i}`}>Mean (%)</th>])}</tr>
          </thead>
          <tbody>
            {rep.comparison.map((r, i) => (
              <tr key={i} className={i === rep.comparison.length - 1 ? "font-bold" : ""} style={i === rep.comparison.length - 1 ? { background: FILL.summary } : undefined}>
                {r.map((x, j) => <td key={j} className={j ? "text-center" : ""}>{x}</td>)}
              </tr>
            ))}
          </tbody>
        </T>
        <p className="mt-3 text-justify"><Label text={rep.targetLine} /></p>
        <p className="mt-2 text-justify"><b>Conclusion:</b> {rep.conclusion}</p>
        {n.analysis.length > 0 && (<><p className="mt-2 font-bold">Analysis:</p><ul className="list-disc pl-6 text-justify">{n.analysis.map((t, i) => <li key={i}>{t}</li>)}</ul></>)}
        {cqi.length > 0 && (<><p className="mt-2 font-bold">Continuous Quality Improvement (CQI) Actions:</p><ul className="list-disc pl-6 text-justify">{cqi.map((t, i) => <li key={i}>{t}</li>)}</ul></>)}
        {rep.signatories.length > 0 && (
          <div className="mt-8 grid break-inside-avoid gap-4" style={{ gridTemplateColumns: `repeat(${rep.signatories.length}, 1fr)` }}>
            {rep.signatories.map((x, i) => (
              <div key={i}><p className="mb-8">{x.label}</p><p className="font-bold">{x.name}</p><p>{x.title}</p></div>
            ))}
          </div>
        )}
      </section>
      <p className="mt-8 text-right text-[8pt] print:hidden">{rep.footer}</p>
    </div>
  );
}

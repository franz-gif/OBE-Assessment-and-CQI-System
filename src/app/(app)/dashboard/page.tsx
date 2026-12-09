import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/db";
import { attainmentHistory, overdueCqi, submissionStatus } from "@/server/dashboard";
import { CQI_STATUS_LABELS } from "@/server/cqi";
import { listUsers } from "@/server/users";
import { pickProgram } from "@/server/programs";
import { mySections } from "@/server/sections";
import { pickTerm, termLabel } from "@/server/terms";
import { requireUser } from "@/lib/session";
import { can, canSeeProgramResults, ROLE_LABELS, ROLES } from "@/lib/roles";
import { AttainmentHeatmap, PiTrend } from "@/components/charts";
import { ProgramTabs } from "@/components/program-tabs";
import { Badge, Card, PageHeader, buttonClass } from "@/components/ui";

export const metadata: Metadata = { title: "Dashboard" };

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-lg border border-neutral-200 bg-white p-4">
      <div className="text-xs text-neutral-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold">{value}</div>
      {note && <div className="mt-0.5 text-xs text-neutral-500">{note}</div>}
    </div>
  );
}

export default async function Dashboard({ searchParams }: PageProps<"/dashboard">) {
  const user = await requireUser();
  const isAdmin = can(user.roles, "users.manage");
  const db = getDb();
  const sp = await searchParams;
  const users = isAdmin ? await listUsers(db) : [];
  const { term } = await pickTerm(db, undefined);
  const mine = term ? await mySections(db, user.id, term.id) : [];

  // Program results (SO Chair, Program Chair, Dean): never the Admin by role alone, never faculty by role alone.
  const picked = await pickProgram(db, sp.program, user.programIds);
  const programs = picked.all.filter((p) => canSeeProgramResults(user, p.id));
  const program = programs.find((p) => p.id === picked.program?.id) ?? programs[0];
  const [history, status, overdue, myOverdue] = await Promise.all([
    program ? attainmentHistory(db, program.id) : null,
    program && term ? submissionStatus(db, program.id, term.id) : [],
    program ? overdueCqi(db, [program.id], term) : [],
    can(user.roles, "cqi.view") && !program ? overdueCqi(db, picked.all.map((p) => p.id), term, user.id) : [],
  ]);
  const col = history ? history.terms.findIndex((t) => t.id === term?.id) : -1;
  const now = history && col >= 0 ? history.rows.map((r) => r.cells[col]).filter((c) => c?.doa) : [];
  const late = program ? overdue : myOverdue;

  return (
    <>
      <PageHeader title={`Hello, ${user.name.split(" ")[0]}`} description={term ? `${termLabel(term)}. Student Outcome assessment, course outcome assessment and CQI.` : "No term yet."} />
      <div className="mb-6 flex flex-wrap gap-1.5">
        {user.roles.map((r) => (
          <Badge key={r} tone={r === "admin" ? "neutral" : "accent"}>{ROLE_LABELS[r]}</Badge>
        ))}
      </div>

      {program && history && (
        <section className="mb-8 space-y-4" aria-label={`${program.code} results`}>
          <ProgramTabs programs={programs} current={program.id} path="/dashboard" />
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="SOs attained this term" value={`${now.filter((c) => c!.attained).length} of ${now.length}`} note={now.length ? "assessed SOs with ratings" : "no ratings yet"} />
            <Stat label="Sections submitted" value={`${status.filter((s) => s.submitted).length} of ${status.length}`} note="sections with indicators to rate" />
            <Stat label="Overdue CQI items" value={String(overdue.length)} note="target term passed, not implemented" />
          </div>
          <Card title={`${program.code} degree of attainment by SO and term`} description="Darker is higher. Open a cell for the SO result.">
            <AttainmentHeatmap terms={history.terms} rows={history.rows} />
          </Card>
          {history.rows.some((r) => r.pis.length) && (
            <Card title="PI trends" description="% of students rated Satisfactory or higher, per performance indicator, all sources pooled.">
              <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
                {history.rows.filter((r) => r.pis.length).map((r) => (
                  <PiTrend key={r.so.id} title={`SO ${r.so.number}`} terms={history.terms} series={r.pis} />
                ))}
              </div>
            </Card>
          )}
          <div className="grid gap-4 md:grid-cols-2">
            <Card title="Submission status" description={term ? termLabel(term) : undefined}>
              {status.length ? (
                <ul className="divide-y divide-neutral-100 text-sm">
                  {[...status].sort((a, b) => Number(a.submitted) - Number(b.submitted)).map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-3 py-2">
                      <Link href={`/sections/${s.id}`} className="min-w-0 hover:underline">
                        <span className="font-medium">{s.courseCode}</span> – {s.name}
                        <span className="block truncate text-xs text-neutral-500">{s.facultyName ?? "No faculty assigned"}</span>
                      </Link>
                      <span className="flex shrink-0 items-center gap-2 text-xs tabular-nums text-neutral-500">
                        {s.rated} / {s.cells} rated
                        {s.submitted ? <Badge tone="neutral">✓ Submitted</Badge> : <Badge tone="muted">Not submitted</Badge>}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-neutral-500">No section of this term is a source in an SO plan yet.</p>
              )}
            </Card>
            <OverdueCard items={late} />
          </div>
        </section>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {(can(user.roles, "ratings.view") || mine.length > 0) && (
          <Card title="My sections" description={term ? termLabel(term) : "No current term yet."}>
            {mine.length ? (
              <ul className="divide-y divide-neutral-100 text-sm">
                {mine.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-3 py-2">
                    <Link href={`/sections/${s.id}`} className="hover:underline">
                      <span className="font-medium">{s.courseCode}</span> – {s.name}
                      <span className="block text-xs text-neutral-500">{s.courseTitle}</span>
                    </Link>
                    <span className="flex shrink-0 items-center gap-2 text-xs tabular-nums text-neutral-500">
                      {s.size} students
                      {s.submittedAt ? <Badge tone="neutral">✓ Submitted</Badge> : <Badge tone="muted">Not submitted</Badge>}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-neutral-600">No sections are assigned to you this term. The Program Chair assigns sections each term.</p>
            )}
          </Card>
        )}

        {!program && can(user.roles, "cqi.view") && <OverdueCard items={myOverdue} />}

        {isAdmin && (
          <Card title="Users" description="Accounts by role (active only).">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              {ROLES.map((r) => (
                <div key={r} className="flex justify-between border-b border-neutral-100 pb-1">
                  <dt className="text-neutral-600">{ROLE_LABELS[r]}</dt>
                  <dd className="font-medium tabular-nums">{users.filter((u) => u.active && u.roles.includes(r)).length}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-4 flex gap-2">
              <Link href="/admin/users/new" className={buttonClass("primary")}>Add user</Link>
              <Link href="/admin/settings" className={buttonClass("secondary")}>Settings</Link>
            </div>
          </Card>
        )}

        {can(user.roles, "audit.view") && (
          <Card title="Audit log" description="Sign-ins, account changes and setting changes.">
            <Link href="/audit" className={buttonClass("secondary")}>Open audit log</Link>
          </Card>
        )}
      </div>
    </>
  );
}

function OverdueCard({ items }: { items: { id: number; title: string; status: keyof typeof CQI_STATUS_LABELS; targetDate: string }[] }) {
  return (
    <Card title="Overdue CQI items" description="Not yet implemented after their target term.">
      {items.length ? (
        <ul className="divide-y divide-neutral-100 text-sm">
          {items.map((i) => (
            <li key={i.id} className="flex items-center justify-between gap-3 py-2">
              <Link href={`/cqi/${i.id}`} className="min-w-0 hover:underline">
                {i.title}
                <span className="block text-xs text-neutral-500">Target: {i.targetDate || "next term"}</span>
              </Link>
              <Badge tone="muted">{CQI_STATUS_LABELS[i.status]}</Badge>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-neutral-500">None.</p>
      )}
    </Card>
  );
}

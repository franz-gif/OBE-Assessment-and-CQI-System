import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/db";
import { pickProgram } from "@/server/programs";
import { listSections } from "@/server/sections";
import { pickTerm, termLabel } from "@/server/terms";
import { requirePermission } from "@/lib/session";
import { can, canInProgram, canSeeStudents } from "@/lib/roles";
import { NoPrograms, NoTerms, ProgramTabs, TermPicker } from "@/components/program-tabs";
import { buttonClass, Card, PageHeader, Table, Td } from "@/components/ui";

export const metadata: Metadata = { title: "Sections" };

export default async function SectionsPage({ searchParams }: PageProps<"/sections">) {
  const user = await requirePermission("curriculum.view");
  const db = getDb();
  const sp = await searchParams;
  const { all, program } = await pickProgram(db, sp.program, user.programIds);
  if (!program) return <NoPrograms admin={can(user.roles, "programs.manage")} />;
  const { all: terms, term } = await pickTerm(db, sp.term);
  if (!term) return <NoTerms canAdd={can(user.roles, "terms.manage")} />;
  const manage = canInProgram(user, "sections.manage", program.id);
  const rows = await listSections(db, program.id, term.id);
  const q = `?program=${encodeURIComponent(program.code)}&term=${term.id}`;

  return (
    <>
      <ProgramTabs programs={all} current={program.id} path="/sections" query={`&term=${term.id}`} />
      <TermPicker terms={terms.map((t) => ({ id: t.id, label: termLabel(t) }))} current={term.id} path="/sections" programCode={program.code} />
      <PageHeader
        title={`${program.code} sections`}
        description={`${termLabel(term)}. Class lists are visible only to the section's faculty, the program's SO Chair and Program Chair, and the Dean.`}
        actions={manage && <Link href={`/sections/new${q}`} className={buttonClass()}>Add section</Link>}
      />
      {rows.length === 0 ? (
        <Card>
          <p className="text-sm text-neutral-500">No sections for {program.code} in this term yet.</p>
        </Card>
      ) : (
        <Table head={["Course", "Section", "Faculty", "Students", ""]}>
          {rows.map((s) => {
            const open = manage || canSeeStudents(user, { programId: program.id, facultyId: s.facultyId });
            return (
              <tr key={s.id}>
                <Td>
                  <span className="font-medium">{s.courseCode}</span>
                  <span className="block text-xs text-neutral-500">{s.courseTitle}</span>
                </Td>
                <Td>{s.name}</Td>
                <Td>{s.facultyName ?? <span className="text-neutral-400">Not assigned</span>}</Td>
                <Td className="tabular-nums">{s.size}</Td>
                <Td className="text-right">
                  {open && (
                    <Link href={`/sections/${s.id}`} className="text-sm underline underline-offset-2">
                      Open
                    </Link>
                  )}
                </Td>
              </tr>
            );
          })}
        </Table>
      )}
    </>
  );
}

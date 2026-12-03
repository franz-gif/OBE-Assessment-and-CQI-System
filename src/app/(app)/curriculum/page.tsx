import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/db";
import { getCurriculum } from "@/server/curriculum";
import { getSettings } from "@/server/settings";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/roles";
import { ActionForm } from "@/components/action-form";
import { buttonClass, Card, PageHeader, Textarea } from "@/components/ui";
import { saveGridAction, saveNamesAction } from "./actions";

export const metadata: Metadata = { title: "Curriculum map" };

const LINKS = [
  ["syllabusUrl", "Syllabus"],
  ["wlapUrl", "WLAP"],
  ["labManualUrl", "Lab manual"],
] as const;

export default async function CurriculumPage() {
  const user = await requirePermission("curriculum.view");
  const edit = can(user.roles, "curriculum.manage");
  const db = getDb();
  const [{ sos, courses }, settings] = await Promise.all([getCurriculum(db), getSettings(db)]);

  const groups: { name: string; courses: typeof courses }[] = [];
  for (const c of courses) {
    if (groups.at(-1)?.name !== c.yearGroup) groups.push({ name: c.yearGroup, courses: [] });
    groups.at(-1)!.courses.push(c);
  }

  const grid = (
    <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white">
      <table className="w-full text-sm">
        <thead className="border-b border-neutral-200 text-xs uppercase tracking-wide text-neutral-500">
          <tr>
            <th className="px-4 py-2.5 text-left font-medium">Course</th>
            {sos.map((so) => (
              <th key={so.id} className="w-14 px-1 py-2.5 text-center font-medium" title={so.statement}>
                SO {so.number}
              </th>
            ))}
            <th className="px-4 py-2.5 text-left font-medium">Links</th>
          </tr>
        </thead>
        {groups.map((g) => (
          <tbody key={g.name} className="divide-y divide-neutral-100">
            <tr className="bg-neutral-50">
              <th colSpan={sos.length + 2} className="px-4 py-1.5 text-left text-xs font-semibold text-neutral-600">
                {g.name}
              </th>
            </tr>
            {g.courses.map((c) => (
              <tr key={c.id}>
                <td className="px-4 py-2">
                  {edit ? (
                    <Link href={`/curriculum/courses/${c.id}`} className="font-medium hover:underline">
                      {c.code}
                    </Link>
                  ) : (
                    <span className="font-medium">{c.code}</span>
                  )}
                  <span className="block text-xs text-neutral-500">{c.title}</span>
                </td>
                {sos.map((so) => {
                  const level = c.levels[so.number] ?? "";
                  return (
                    <td key={so.id} className="px-1 py-2 text-center">
                      {edit ? (
                        <select
                          name={`cell:${c.id}:${so.id}`}
                          defaultValue={level}
                          aria-label={`${c.code} SO ${so.number}`}
                          className="h-8 w-12 rounded border border-neutral-300 bg-white text-center text-sm"
                        >
                          <option value="">–</option>
                          <option>I</option>
                          <option>E</option>
                          <option>D</option>
                        </select>
                      ) : (
                        <span className={level ? "font-semibold" : "text-neutral-300"}>{level || "–"}</span>
                      )}
                    </td>
                  );
                })}
                <td className="px-4 py-2 text-xs">
                  {LINKS.filter(([k]) => c[k]).map(([k, label]) => (
                    <a key={k} href={c[k]!} target="_blank" rel="noopener noreferrer" className="mr-3 underline underline-offset-2 hover:text-neutral-500">
                      {label}
                    </a>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );

  return (
    <>
      <PageHeader
        title="Curriculum map"
        description="I = Introductory, E = Enabling, D = Demonstrative. Hover an SO heading to read it."
        actions={
          <div className="flex flex-wrap gap-2">
            <a href="/curriculum/export" className={buttonClass("secondary")}>
              Export DOCX
            </a>
            {edit && (
              <>
                <Link href="/curriculum/import" className={buttonClass("secondary")}>
                  Import DOCX
                </Link>
                <Link href="/curriculum/courses/new" className={buttonClass()}>
                  Add course
                </Link>
              </>
            )}
          </div>
        }
      />
      {courses.length === 0 ? (
        <Card>
          <p className="text-sm text-neutral-500">No courses yet. {edit ? "Import the curriculum map DOCX or add courses one at a time." : ""}</p>
        </Card>
      ) : edit ? (
        <ActionForm action={saveGridAction} submitLabel="Save map" className="space-y-4">
          {grid}
        </ActionForm>
      ) : (
        grid
      )}

      {edit && (
        <Card title="Names under the map" description="One per line, as they appear under the table. Printed in the export only when switched on." className="mt-6">
          <ActionForm action={saveNamesAction} submitLabel="Save names" variant="secondary">
            <Textarea name="names" rows={4} defaultValue={settings.mapNames.join("\n")} aria-label="Names" />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="print" defaultChecked={settings.printMapNames} className="accent-neutral-900" />
              Print these names on the exported map
            </label>
          </ActionForm>
        </Card>
      )}
    </>
  );
}

import type { Metadata } from "next";
import { getDb } from "@/db";
import { TEMPLATE_TYPES } from "@/db/schema";
import { pickProgram } from "@/server/programs";
import { canManageTemplates, listTemplates } from "@/server/templates";
import { FIELDS, TEMPLATE_LABELS, type Field } from "@/lib/template-fields";
import { requirePermission } from "@/lib/session";
import { ActionForm } from "@/components/action-form";
import { ProgramTabs } from "@/components/program-tabs";
import { Badge, buttonClass, Card, Input, PageHeader } from "@/components/ui";
import { activateAction, uploadAction } from "./actions";

export const metadata: Metadata = { title: "Report templates" };

const ALL = { id: 0, code: "ALL" };

function FieldList({ fields }: { fields: Field[] }) {
  return (
    <ul className="space-y-0.5 pl-4">
      {fields.map((f) => (
        <li key={f.tag}>
          <code className="text-xs">{f.loop ? `{{#${f.tag}}} … {{/${f.tag}}}` : `{{${f.tag}}}`}</code>
          <span className="text-neutral-600"> – {f.desc}{f.required ? " (required)" : ""}{f.table ? " · table-row loop" : ""}</span>
          {f.loop && <FieldList fields={f.loop} />}
        </li>
      ))}
    </ul>
  );
}

export default async function TemplatesPage({ searchParams }: PageProps<"/templates">) {
  const user = await requirePermission("templates.manage");
  const db = getDb();
  const sp = await searchParams;
  const picked = await pickProgram(db, sp.program, user.programIds);
  const mine = picked.all.filter((p) => canManageTemplates(user, p.id));
  const scopes = [...(canManageTemplates(user, null) ? [ALL] : []), ...mine];
  const wanted = typeof sp.program === "string" ? sp.program.toUpperCase() : undefined;
  const current = scopes.find((s) => s.code === wanted) ?? scopes[0];
  if (!current) return <p className="rounded-lg border border-neutral-200 bg-white p-5 text-sm text-neutral-500">You are not assigned to a program. Ask the Admin.</p>;
  const programId = current.id === 0 ? null : current.id;
  const lists = await Promise.all(TEMPLATE_TYPES.map((t) => listTemplates(db, t, programId)));

  return (
    <>
      <ProgramTabs programs={scopes} current={current.id} path="/templates" />
      <PageHeader
        title={programId === null ? "Report templates · all programs" : `Report templates · ${current.code}`}
        description={
          programId === null
            ? "Templates for every program. A program's own active template wins over these; with none active, the built-in layout is used."
            : `Templates for ${current.code} only. They win over the college-wide ones (tab ALL).`
        }
      />
      <div className="space-y-6">
        {TEMPLATE_TYPES.map((type, i) => {
          const list = lists[i];
          const active = list.find((t) => t.active);
          return (
            <Card key={type} title={TEMPLATE_LABELS[type]} description={active ? `In use: version ${active.version} (${active.fileName}).` : "In use: the built-in layout."}>
              <div className="mb-4 flex flex-wrap gap-2">
                <a href={`/templates/sample/${type}`} className={buttonClass("secondary")}>Sample template with every placeholder (.docx)</a>
                {active && <ActionForm action={activateAction.bind(null, type, programId, null)} submitLabel="Use the built-in layout" variant="secondary" className="space-y-2" />}
              </div>
              <details className="mb-4 text-sm">
                <summary className="cursor-pointer font-medium">Placeholders</summary>
                <p className="my-2 text-xs text-neutral-500">
                  Write placeholders in double braces. A loop repeats what is between its tags; with both tags in one table row it repeats the row. Inside a loop, use the names listed under it. Text with line breaks keeps them.
                </p>
                <FieldList fields={FIELDS[type]} />
              </details>
              {list.length > 0 && (
                <div className="mb-4 overflow-x-auto rounded-md border border-neutral-200">
                  <table className="w-full text-sm">
                    <thead className="border-b border-neutral-200 text-left text-xs uppercase tracking-wide text-neutral-500">
                      <tr><th className="px-3 py-2 font-medium">Version</th><th className="px-3 py-2 font-medium">File</th><th className="px-3 py-2 font-medium">Check</th><th className="px-3 py-2" /></tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {list.map((t) => (
                        <tr key={t.id}>
                          <td className="px-3 py-2 align-top">v{t.version} {t.active && <Badge tone="accent">Active</Badge>}</td>
                          <td className="px-3 py-2 align-top">
                            <a href={`/templates/${t.id}/file`} className="underline underline-offset-2">{t.fileName}</a>
                            <div className="text-xs text-neutral-500">{t.uploadedAt.toLocaleString("en-PH")} · {t.tags.length} placeholders</div>
                          </td>
                          <td className="px-3 py-2 align-top text-xs">
                            {t.missing.length ? <span className="text-amber-800">Missing: {t.missing.map((m) => `{{${m}}}`).join(", ")}</span> : <span className="text-neutral-500">All required placeholders used</span>}
                          </td>
                          <td className="px-3 py-2 align-top">
                            <div className="flex flex-wrap justify-end gap-2">
                              <a href={`/templates/${t.id}/preview`} className={buttonClass("secondary")}>Preview with sample data</a>
                              {!t.active && <ActionForm action={activateAction.bind(null, type, programId, t.id)} submitLabel="Activate" className="space-y-2" />}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <ActionForm action={uploadAction.bind(null, type, programId)} submitLabel="Upload new version" variant="secondary" className="space-y-2">
                <Input type="file" name="file" accept=".docx" required aria-label={`${TEMPLATE_LABELS[type]} template (.docx)`} />
                <p className="text-xs text-neutral-500">Word .docx, up to 10 MB. Macro-enabled files are refused. New versions start inactive.</p>
              </ActionForm>
            </Card>
          );
        })}
      </div>
    </>
  );
}

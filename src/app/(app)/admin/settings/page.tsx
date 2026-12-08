import type { Metadata } from "next";
import { getDb } from "@/db";
import { getSettings } from "@/server/settings";
import { requirePermission } from "@/lib/session";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Input, PageHeader } from "@/components/ui";
import { saveSettingsAction } from "./actions";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  await requirePermission("settings.manage");
  const s = await getSettings(getDb());
  const dc = s.documentCodes;
  return (
    <>
      <PageHeader title="Institution settings" description="Printed on every report. Change these to use the system for another campus. Programs are managed under Programs." />
      <ActionForm action={saveSettingsAction} submitLabel="Save settings" className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2">
          <Card title="Institution">
            <div className="space-y-4">
              <Field label="Institution name">
                <Input name="institutionName" defaultValue={s.institutionName} required />
              </Field>
              <Field label="Campus">
                <Input name="campus" defaultValue={s.campus} />
              </Field>
              <Field label="College">
                <Input name="college" defaultValue={s.college} required />
              </Field>
            </div>
          </Card>
          <Card title="Document codes" description="Shown on generated forms.">
            <div className="space-y-4">
              <Field label="CQI form code">
                <Input name="cqiForm" defaultValue={dc.cqiForm ?? ""} placeholder="TIP-QA-016" />
              </Field>
              <Field label="CQI form revision status / date">
                <Input name="cqiRevision" defaultValue={dc.cqiRevision ?? ""} placeholder="1 / 2023 Jan 23" />
              </Field>
              <Field label="SO assessment report code">
                <Input name="soReport" defaultValue={dc.soReport ?? ""} />
              </Field>
              <Field label="Curriculum map code">
                <Input name="curriculumMap" defaultValue={dc.curriculumMap ?? ""} />
              </Field>
            </div>
          </Card>
          <Card title="Automatic CQI items" description="Besides an SO that is not attained and a course below the expected mean rating, SO results create a CQI item for a performance indicator when:">
            <div className="space-y-4">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="cqiUnsat" defaultChecked={s.cqiRules.unsatisfactory} className="accent-neutral-900" /> any student was rated Unsatisfactory or lower
              </label>
              <Field label="or this share of students (%) was rated exactly at the Satisfactory threshold">
                <Input name="cqiAtPct" type="number" min={1} max={100} step="any" defaultValue={s.cqiRules.atThresholdPct} required className="w-32" />
              </Field>
            </div>
          </Card>
          <Card title="Logo" description="PNG or JPEG, up to 512 KB.">
            <div className="space-y-4">
              {s.logo ? (
                // eslint-disable-next-line @next/next/no-img-element -- data URL from settings
                <img src={s.logo} alt="Current logo" className="h-20 w-20 rounded border border-neutral-200 object-contain p-1" />
              ) : (
                <p className="text-sm text-neutral-500">No logo uploaded.</p>
              )}
              <Field label="Upload a new logo">
                <input name="logo" type="file" accept="image/png,image/jpeg" className="block w-full text-sm file:mr-3 file:rounded-md file:border file:border-neutral-300 file:bg-white file:px-3 file:py-1.5 file:text-sm" />
              </Field>
              {s.logo && (
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="removeLogo" className="accent-neutral-900" /> Remove the current logo
                </label>
              )}
            </div>
          </Card>
        </div>
      </ActionForm>
    </>
  );
}

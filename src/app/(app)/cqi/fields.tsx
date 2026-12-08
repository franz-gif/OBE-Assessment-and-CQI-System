import { CQI_SOURCES } from "@/db/schema";
import { CQI_SOURCE_LABELS, type CqiItem } from "@/server/cqi";
import { Field, Input, Textarea } from "@/components/ui";

/** The CQI form's fields (TIP-QA-016), for the new-item form and the item page. */
export function CqiFields({ item }: { item?: Partial<CqiItem> }) {
  const sources = item?.sources ?? [];
  return (
    <>
      <fieldset className="space-y-1.5">
        <legend className="text-sm font-medium text-neutral-800">Source of improvement</legend>
        <div className="grid gap-1 sm:grid-cols-2">
          {CQI_SOURCES.map((k) => (
            <label key={k} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="sources" value={k} defaultChecked={sources.includes(k)} className="accent-neutral-900" />
              {CQI_SOURCE_LABELS[k]}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="Others (specify)" hint="e.g. Faculty Coaching, Research, Thesis Guidelines, Audit Checklist.">
        <Input name="othersSpecify" defaultValue={item?.othersSpecify ?? ""} maxLength={200} />
      </Field>
      <Field label="Current state / condition / practice">
        <Textarea name="currentState" defaultValue={item?.currentState ?? ""} rows={5} maxLength={4000} />
      </Field>
      <Field label="Particulars (recommended improvement)" hint="One improvement per line.">
        <Textarea name="particulars" defaultValue={item?.particulars ?? ""} rows={4} maxLength={4000} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Needed resource/s (if any)">
          <Textarea name="neededResources" defaultValue={item?.neededResources ?? ""} rows={3} maxLength={2000} />
        </Field>
        <Field label="Expected outcome / benefits">
          <Textarea name="expectedOutcome" defaultValue={item?.expectedOutcome ?? ""} rows={3} maxLength={2000} />
        </Field>
        <Field label="Implementation target date">
          <Input name="targetDate" defaultValue={item?.targetDate ?? ""} maxLength={200} />
        </Field>
        <Field label="Responsible">
          <Input name="responsible" defaultValue={item?.responsible ?? ""} maxLength={500} />
        </Field>
      </div>
    </>
  );
}

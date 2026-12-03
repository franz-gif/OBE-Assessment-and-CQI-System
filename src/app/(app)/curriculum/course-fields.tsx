import { Field, Input } from "@/components/ui";

type Course = { code: string; title: string; yearGroup: string; syllabusUrl: string | null; wlapUrl: string | null; labManualUrl: string | null };

export function CourseFields({ c, groups }: { c?: Course; groups: string[] }) {
  return (
    <>
      <div className="grid gap-4 md:grid-cols-[10rem_1fr]">
        <Field label="Code">
          <Input name="code" defaultValue={c?.code} placeholder="CIT 403" required />
        </Field>
        <Field label="Title">
          <Input name="title" defaultValue={c?.title} required />
        </Field>
      </div>
      <Field label="Year level" hint="Pick an existing group or type a new one.">
        <Input name="yearGroup" defaultValue={c?.yearGroup} list="year-groups" required />
      </Field>
      <datalist id="year-groups">
        {groups.map((g) => (
          <option key={g} value={g} />
        ))}
      </datalist>
      <Field label="Syllabus link">
        <Input name="syllabusUrl" type="url" defaultValue={c?.syllabusUrl ?? ""} placeholder="https://" />
      </Field>
      <Field label="WLAP link">
        <Input name="wlapUrl" type="url" defaultValue={c?.wlapUrl ?? ""} placeholder="https://" />
      </Field>
      <Field label="Lab manual link">
        <Input name="labManualUrl" type="url" defaultValue={c?.labManualUrl ?? ""} placeholder="https://" />
      </Field>
    </>
  );
}

import { Field, Input, inputClass } from "@/components/ui";

export function SectionFields({
  courses,
  faculty,
  termId,
  s,
}: {
  courses: { id: number; code: string; title: string }[];
  faculty: { id: string; name: string }[];
  termId: number;
  s?: { courseId: number; name: string; facultyId: string | null };
}) {
  return (
    <>
      <input type="hidden" name="termId" value={termId} />
      <Field label="Course">
        <select name="courseId" defaultValue={s?.courseId ?? ""} className={inputClass} required>
          <option value="" disabled>Choose a course</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code} – {c.title}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Section name" hint='As it should print in the reports, e.g. "Section 1" or "S1".'>
        <Input name="name" defaultValue={s?.name} required maxLength={40} />
      </Field>
      <Field label="Faculty">
        <select name="facultyId" defaultValue={s?.facultyId ?? ""} className={inputClass}>
          <option value="">Not assigned yet</option>
          {faculty.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      </Field>
    </>
  );
}

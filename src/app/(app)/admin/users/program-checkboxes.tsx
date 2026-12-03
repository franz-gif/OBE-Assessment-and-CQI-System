export function ProgramCheckboxes({ programs, selected = [] }: { programs: { id: number; code: string; name: string }[]; selected?: number[] }) {
  if (!programs.length) return null;
  return (
    <fieldset className="space-y-1.5">
      <legend className="mb-1.5 text-sm font-medium text-neutral-800">Programs</legend>
      <p className="text-xs text-neutral-500">A Program Chair edits only these programs. Admin and Dean cover all programs.</p>
      <div className="flex flex-wrap gap-2">
        {programs.map((p) => (
          <label key={p.id} title={p.name} className="flex items-center gap-2 rounded-md border border-neutral-200 px-3 py-1.5 text-sm has-[:checked]:border-neutral-900">
            <input type="checkbox" name="programIds" value={p.id} defaultChecked={selected.includes(p.id)} className="accent-neutral-900" />
            {p.code}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

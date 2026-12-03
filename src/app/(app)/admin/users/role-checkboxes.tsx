import { ROLE_LABELS, ROLES, type Role } from "@/lib/roles";

const HINTS: Record<Role, string> = {
  faculty: "Enters ratings for their own sections",
  so_chair: "Runs the term's SO assessment and reports",
  program_chair: "Manages outcomes, curriculum and sections",
  dean: "Views and approves everything in the college",
  admin: "Manages users and settings; cannot see student ratings",
};

export function RoleCheckboxes({ selected = [] }: { selected?: readonly Role[] }) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="mb-1.5 text-sm font-medium text-neutral-800">Roles</legend>
      {ROLES.map((r) => (
        <label key={r} className="flex items-start gap-2.5 rounded-md border border-neutral-200 px-3 py-2 text-sm has-[:checked]:border-neutral-900">
          <input type="checkbox" name="roles" value={r} defaultChecked={selected.includes(r)} className="mt-0.5 accent-neutral-900" />
          <span>
            <span className="font-medium">{ROLE_LABELS[r]}</span>
            <span className="block text-xs text-neutral-500">{HINTS[r]}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

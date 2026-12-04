import Link from "next/link";

/** Switches the page between programs with ?program=CODE. Hidden when there is only one program. */
export function ProgramTabs({ programs, current, path, query = "" }: { programs: { id: number; code: string }[]; current: number; path: string; query?: string }) {
  if (programs.length < 2) return null;
  return (
    <nav aria-label="Program" className="mb-6 flex flex-wrap gap-1 border-b border-neutral-200">
      {programs.map((p) => (
        <Link
          key={p.id}
          href={`${path}?program=${encodeURIComponent(p.code)}${query}`}
          aria-current={p.id === current ? "page" : undefined}
          className={`-mb-px border-b-2 px-3 py-2 text-sm ${p.id === current ? "border-accent font-medium" : "border-transparent text-neutral-500 hover:text-neutral-900"}`}
        >
          {p.code}
        </Link>
      ))}
    </nav>
  );
}

export function NoPrograms({ admin }: { admin: boolean }) {
  return (
    <p className="rounded-lg border border-neutral-200 bg-white p-5 text-sm text-neutral-500">
      No programs yet.{" "}
      {admin ? (
        <Link href="/admin/programs" className="underline">Add one under Programs.</Link>
      ) : (
        "Ask the Admin to add your program."
      )}
    </p>
  );
}

/** Term switcher (?term=id), keeping the program. */
export function TermPicker({ terms, current, path, programCode }: { terms: { id: number; label: string }[]; current: number; path: string; programCode: string }) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-1.5 text-sm">
      <span className="mr-1 text-neutral-500">Term:</span>
      {terms.map((t) => (
        <Link
          key={t.id}
          href={`${path}?program=${encodeURIComponent(programCode)}&term=${t.id}`}
          aria-current={t.id === current ? "page" : undefined}
          className={`rounded-md border px-2.5 py-1 ${t.id === current ? "border-neutral-900 font-medium" : "border-neutral-200 text-neutral-600 hover:border-neutral-400"}`}
        >
          {t.label}
        </Link>
      ))}
    </div>
  );
}

export function NoTerms({ canAdd }: { canAdd: boolean }) {
  return (
    <p className="rounded-lg border border-neutral-200 bg-white p-5 text-sm text-neutral-500">
      No terms yet.{" "}
      {canAdd ? (
        <Link href="/admin/terms" className="underline">Add the current term under Terms.</Link>
      ) : (
        "Ask the Admin or the Dean to add the current term."
      )}
    </p>
  );
}

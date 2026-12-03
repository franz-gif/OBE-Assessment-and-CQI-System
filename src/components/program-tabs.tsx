import Link from "next/link";

/** Switches the page between programs with ?program=CODE. Hidden when there is only one program. */
export function ProgramTabs({ programs, current, path }: { programs: { id: number; code: string }[]; current: number; path: string }) {
  if (programs.length < 2) return null;
  return (
    <nav aria-label="Program" className="mb-6 flex flex-wrap gap-1 border-b border-neutral-200">
      {programs.map((p) => (
        <Link
          key={p.id}
          href={`${path}?program=${encodeURIComponent(p.code)}`}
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

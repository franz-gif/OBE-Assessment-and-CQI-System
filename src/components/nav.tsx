"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type NavItem = { href: string; label: string };

export function Nav({ items }: { items: NavItem[] }) {
  const path = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto md:flex-col">
      {items.map((i) => {
        const active = path === i.href || path.startsWith(i.href + "/");
        return (
          <Link
            key={i.href}
            href={i.href}
            aria-current={active ? "page" : undefined}
            className={`whitespace-nowrap rounded-md border-l-2 px-3 py-2 text-sm transition-colors ${
              active
                ? "border-accent bg-neutral-100 font-medium text-neutral-950"
                : "border-transparent text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950"
            }`}
          >
            {i.label}
          </Link>
        );
      })}
    </nav>
  );
}

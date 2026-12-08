import { getDb } from "@/db";
import { getSettings } from "@/server/settings";
import { requireUser } from "@/lib/session";
import { can, ROLE_LABELS, type Permission } from "@/lib/roles";
import { Nav, type NavItem } from "@/components/nav";
import { Button } from "@/components/ui";
import { logout } from "../login/actions";

const NAV: (NavItem & { permission?: Permission })[] = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/outcomes", label: "Outcomes & PIs", permission: "curriculum.view" },
  { href: "/curriculum", label: "Curriculum map", permission: "curriculum.view" },
  { href: "/sections", label: "Sections", permission: "curriculum.view" },
  { href: "/plans", label: "SO plans", permission: "curriculum.view" },
  { href: "/results", label: "SO results", permission: "results.view" },
  { href: "/cqi", label: "CQI", permission: "cqi.view" },
  { href: "/templates", label: "Templates", permission: "templates.manage" },
  { href: "/admin/programs", label: "Programs", permission: "programs.manage" },
  { href: "/admin/terms", label: "Terms", permission: "terms.manage" },
  { href: "/admin/users", label: "Users", permission: "users.manage" },
  { href: "/admin/settings", label: "Settings", permission: "settings.manage" },
  { href: "/audit", label: "Audit log", permission: "audit.view" },
  { href: "/account", label: "My account" },
];

export default async function AppLayout({ children }: LayoutProps<"/">) {
  // The account page must stay reachable while a password change is pending; each page checks again itself.
  const user = await requireUser({ allowPasswordChange: true });
  const s = await getSettings(getDb());
  const items = user.mustChangePassword
    ? NAV.filter((i) => i.href === "/account")
    : NAV.filter((i) => !i.permission || can(user.roles, i.permission));

  return (
    <div className="min-h-screen md:flex">
      <aside className="border-b border-neutral-200 bg-white md:sticky md:top-0 md:flex md:h-screen md:w-60 md:flex-col md:border-r md:border-b-0">
        <div className="flex items-center gap-3 px-4 py-4">
          {s.logo ? (
            // eslint-disable-next-line @next/next/no-img-element -- data URL from settings
            <img src={s.logo} alt="" className="h-8 w-8 object-contain" />
          ) : (
            <div className="h-8 w-1.5 rounded bg-accent" />
          )}
          <div className="min-w-0">
            <div className="text-sm font-semibold">OBE Assess</div>
            <div className="truncate text-xs text-neutral-500">{s.college}</div>
          </div>
        </div>
        <div className="px-2 pb-2 md:flex-1">
          <Nav items={items} />
        </div>
        <div className="hidden border-t border-neutral-200 p-4 md:block">
          <div className="truncate text-sm font-medium">{user.name}</div>
          <div className="truncate text-xs text-neutral-500">{user.roles.map((r) => ROLE_LABELS[r]).join(", ")}</div>
          <form action={logout} className="mt-3">
            <Button variant="secondary" className="w-full">Sign out</Button>
          </form>
        </div>
      </aside>
      <div className="flex-1">
        <div className="flex items-center justify-end gap-3 border-b border-neutral-200 bg-white px-4 py-2 md:hidden">
          <span className="truncate text-sm">{user.name}</span>
          <form action={logout}>
            <Button variant="ghost">Sign out</Button>
          </form>
        </div>
        <main className="mx-auto max-w-5xl px-4 py-8 md:px-8">{children}</main>
      </div>
    </div>
  );
}

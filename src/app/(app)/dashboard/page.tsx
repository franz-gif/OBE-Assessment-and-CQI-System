import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/db";
import { listUsers } from "@/server/users";
import { requireUser } from "@/lib/session";
import { can, ROLE_LABELS, ROLES } from "@/lib/roles";
import { Badge, Card, PageHeader, buttonClass } from "@/components/ui";

export const metadata: Metadata = { title: "Dashboard" };

export default async function Dashboard() {
  const user = await requireUser();
  const isAdmin = can(user.roles, "users.manage");
  const users = isAdmin ? await listUsers(getDb()) : [];

  return (
    <>
      <PageHeader
        title={`Hello, ${user.name.split(" ")[0]}`}
        description="Student Outcome assessment, course outcome assessment and CQI."
      />
      <div className="mb-6 flex flex-wrap gap-1.5">
        {user.roles.map((r) => (
          <Badge key={r} tone={r === "admin" ? "neutral" : "accent"}>
            {ROLE_LABELS[r]}
          </Badge>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {can(user.roles, "ratings.view") && (
          <Card title="My sections" description="Sections you handle this term, with their rating sheets.">
            <p className="text-sm text-neutral-600">No sections are assigned to you yet. The Program Chair assigns sections each term.</p>
          </Card>
        )}

        {isAdmin && (
          <Card title="Users" description="Accounts by role (active only).">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              {ROLES.map((r) => (
                <div key={r} className="flex justify-between border-b border-neutral-100 pb-1">
                  <dt className="text-neutral-600">{ROLE_LABELS[r]}</dt>
                  <dd className="font-medium tabular-nums">{users.filter((u) => u.active && u.roles.includes(r)).length}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-4 flex gap-2">
              <Link href="/admin/users/new" className={buttonClass("primary")}>Add user</Link>
              <Link href="/admin/settings" className={buttonClass("secondary")}>Settings</Link>
            </div>
          </Card>
        )}

        {can(user.roles, "audit.view") && (
          <Card title="Audit log" description="Sign-ins, account changes and setting changes.">
            <Link href="/audit" className={buttonClass("secondary")}>Open audit log</Link>
          </Card>
        )}
      </div>
    </>
  );
}

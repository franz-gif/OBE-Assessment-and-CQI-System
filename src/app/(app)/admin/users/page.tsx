import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/db";
import { listUsers } from "@/server/users";
import { requirePermission } from "@/lib/session";
import { ROLE_LABELS } from "@/lib/roles";
import { Badge, PageHeader, Table, Td, buttonClass } from "@/components/ui";

export const metadata: Metadata = { title: "Users" };

export default async function UsersPage() {
  await requirePermission("users.manage");
  const users = await listUsers(getDb());
  return (
    <>
      <PageHeader
        title="Users"
        description="Faculty, SO Committee, Program Chair, Dean and Admin accounts."
        actions={<Link href="/admin/users/new" className={buttonClass("primary")}>Add user</Link>}
      />
      <Table head={["Name", "Email", "Roles", "Status", "Last sign-in"]}>
        {users.map((u) => (
          <tr key={u.id} className="hover:bg-neutral-50">
            <Td>
              <Link href={`/admin/users/${u.id}`} className="font-medium underline-offset-2 hover:underline">
                {u.name}
              </Link>
            </Td>
            <Td className="text-neutral-600">{u.email}</Td>
            <Td>
              <div className="flex flex-wrap gap-1">
                {u.roles.map((r) => (
                  <Badge key={r} tone="muted">{ROLE_LABELS[r]}</Badge>
                ))}
              </div>
            </Td>
            <Td>{u.active ? "Active" : <span className="text-neutral-400">Inactive</span>}</Td>
            <Td className="text-neutral-600 tabular-nums">{u.lastLoginAt ? u.lastLoginAt.toLocaleString("en-PH") : "Never"}</Td>
          </tr>
        ))}
      </Table>
    </>
  );
}

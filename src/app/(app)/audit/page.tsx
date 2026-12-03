import type { Metadata } from "next";
import { getDb } from "@/db";
import { listAudit } from "@/server/audit";
import { requirePermission } from "@/lib/session";
import { PageHeader, Table, Td } from "@/components/ui";

export const metadata: Metadata = { title: "Audit log" };

export default async function AuditPage() {
  await requirePermission("audit.view");
  const rows = await listAudit(getDb());
  return (
    <>
      <PageHeader title="Audit log" description="The latest 200 events." />
      <Table head={["When", "Who", "Action", "Details"]}>
        {rows.map((r) => (
          <tr key={r.id}>
            <Td className="whitespace-nowrap text-neutral-600 tabular-nums">{r.at.toLocaleString("en-PH")}</Td>
            <Td>{r.actorName ?? <span className="text-neutral-400">—</span>}</Td>
            <Td className="font-mono text-xs">{r.action}</Td>
            <Td className="max-w-md break-words font-mono text-xs text-neutral-600">{r.meta ? JSON.stringify(r.meta) : ""}</Td>
          </tr>
        ))}
      </Table>
    </>
  );
}

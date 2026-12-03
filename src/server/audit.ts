import { desc, eq } from "drizzle-orm";
import type { DB } from "@/db";
import { auditLog, users } from "@/db/schema";

export type AuditEntry = {
  actorId: string | null;
  action: string;
  entity?: string;
  entityId?: string;
  meta?: Record<string, unknown>;
};

/** Never put passwords, ratings or student names in meta. */
export async function writeAudit(db: DB, e: AuditEntry) {
  await db.insert(auditLog).values({
    actorId: e.actorId,
    action: e.action,
    entity: e.entity,
    entityId: e.entityId,
    meta: e.meta,
  });
}

export async function listAudit(db: DB, limit = 200) {
  return db
    .select({
      id: auditLog.id,
      at: auditLog.at,
      action: auditLog.action,
      entity: auditLog.entity,
      entityId: auditLog.entityId,
      meta: auditLog.meta,
      actorName: users.name,
      actorEmail: users.email,
    })
    .from(auditLog)
    .leftJoin(users, eq(users.id, auditLog.actorId))
    .orderBy(desc(auditLog.id))
    .limit(limit);
}

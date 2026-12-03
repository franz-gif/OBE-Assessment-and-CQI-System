import bcrypt from "bcryptjs";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "@/db";
import { users } from "@/db/schema";
import { ROLES, type Role } from "@/lib/roles";
import { writeAudit } from "./audit";
import { setUserPrograms } from "./programs";

export type Result<T = undefined> = { ok: true; value: T } | { ok: false; error: string };

const password = z
  .string()
  .min(10, "Password must be at least 10 characters.")
  .max(200, "Password is too long.");

export const userInput = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.")),
  name: z.string().trim().min(2, "Enter the full name.").max(120),
  roles: z.array(z.enum(ROLES)).min(1, "Choose at least one role."),
  programIds: z.array(z.coerce.number().int().positive()).default([]),
});

export const newUserInput = userInput.extend({ password });

function firstError(e: z.ZodError) {
  return e.issues[0]?.message ?? "Invalid input.";
}

export const hashPassword = (p: string) => bcrypt.hash(p, 10);
// Compared when the email is unknown, so a wrong email takes as long as a wrong password.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);

export async function listUsers(db: DB) {
  return db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      roles: users.roles,
      active: users.active,
      lastLoginAt: users.lastLoginAt,
    })
    .from(users)
    .orderBy(asc(users.name));
}

export async function getUser(db: DB, id: string) {
  if (!z.uuid().safeParse(id).success) return undefined;
  return db.query.users.findFirst({ where: eq(users.id, id) });
}

export async function createUser(db: DB, actorId: string | null, raw: unknown): Promise<Result<{ id: string }>> {
  const p = newUserInput.safeParse(raw);
  if (!p.success) return { ok: false, error: firstError(p.error) };
  const { email, name, roles, programIds } = p.data;
  if (await db.query.users.findFirst({ where: eq(users.email, email) }))
    return { ok: false, error: "A user with this email already exists." };
  const [u] = await db
    .insert(users)
    .values({ email, name, roles, passwordHash: await hashPassword(p.data.password), mustChangePassword: true })
    .returning({ id: users.id });
  const programs = await setUserPrograms(db, u.id, programIds);
  await writeAudit(db, { actorId, action: "user.create", entity: "user", entityId: u.id, meta: { email, roles, programs } });
  return { ok: true, value: { id: u.id } };
}

export async function updateUser(
  db: DB,
  actorId: string,
  id: string,
  raw: { name: unknown; roles: unknown; active: unknown; programIds?: unknown },
): Promise<Result> {
  // programIds left out means "unchanged".
  const p = userInput.pick({ name: true, roles: true }).extend({ active: z.boolean(), programIds: userInput.shape.programIds.removeDefault().optional() }).safeParse(raw);
  if (!p.success) return { ok: false, error: firstError(p.error) };
  const before = await getUser(db, id);
  if (!before) return { ok: false, error: "User not found." };
  // An admin cannot lock themself out.
  if (id === actorId && (!p.data.active || !p.data.roles.includes("admin")))
    return { ok: false, error: "You cannot remove your own Admin role or deactivate your own account." };
  const { programIds, ...fields } = p.data;
  await db.update(users).set(fields).where(eq(users.id, id));
  const programs = programIds && (await setUserPrograms(db, id, programIds));
  await writeAudit(db, {
    actorId,
    action: "user.update",
    entity: "user",
    entityId: id,
    meta: {
      before: { name: before.name, roles: before.roles, active: before.active },
      after: { ...fields, ...(programs && { programs }) },
    },
  });
  return { ok: true, value: undefined };
}

export async function resetPassword(db: DB, actorId: string, id: string, newPassword: unknown): Promise<Result> {
  const p = password.safeParse(newPassword);
  if (!p.success) return { ok: false, error: firstError(p.error) };
  if (!(await getUser(db, id))) return { ok: false, error: "User not found." };
  await db
    .update(users)
    .set({ passwordHash: await hashPassword(p.data), mustChangePassword: true })
    .where(eq(users.id, id));
  await writeAudit(db, { actorId, action: "user.reset_password", entity: "user", entityId: id });
  return { ok: true, value: undefined };
}

export async function changeOwnPassword(db: DB, userId: string, current: unknown, next: unknown): Promise<Result> {
  const u = await getUser(db, userId);
  if (!u || typeof current !== "string" || !(await bcrypt.compare(current, u.passwordHash)))
    return { ok: false, error: "Your current password is not correct." };
  const p = password.safeParse(next);
  if (!p.success) return { ok: false, error: firstError(p.error) };
  if (p.data === current) return { ok: false, error: "Choose a password different from the current one." };
  await db
    .update(users)
    .set({ passwordHash: await hashPassword(p.data), mustChangePassword: false })
    .where(eq(users.id, userId));
  await writeAudit(db, { actorId: userId, action: "user.change_password", entity: "user", entityId: userId });
  return { ok: true, value: undefined };
}

// shortcut: no lockout or rate limit on failed logins; add one (per email + IP) before go-live.
export async function verifyLogin(db: DB, email: unknown, pw: unknown) {
  if (typeof email !== "string" || typeof pw !== "string") return null;
  const e = email.trim().toLowerCase();
  const u = await db.query.users.findFirst({ where: eq(users.email, e) });
  const ok = await bcrypt.compare(pw, u?.passwordHash ?? DUMMY_HASH);
  if (!u || !ok || !u.active) {
    await writeAudit(db, { actorId: u?.id ?? null, action: "auth.login_failed", meta: { email: e } });
    return null;
  }
  await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, u.id));
  await writeAudit(db, { actorId: u.id, action: "auth.login", entity: "user", entityId: u.id });
  return { id: u.id, name: u.name, email: u.email, roles: u.roles as Role[] };
}

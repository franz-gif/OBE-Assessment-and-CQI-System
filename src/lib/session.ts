import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getDb } from "@/db";
import { getUser } from "@/server/users";
import { getProgramIds } from "@/server/programs";
import { getSection } from "@/server/sections";
import { can, canInProgram, canSeeStudents, type Permission, type Role } from "@/lib/roles";

export type CurrentUser = { id: string; name: string; email: string; roles: Role[]; programIds: number[]; mustChangePassword: boolean };

/** The signed-in user, read fresh from the database so role changes and deactivation apply at once. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;
  const u = await getUser(getDb(), id);
  if (!u || !u.active) return null;
  const programIds = await getProgramIds(getDb(), u.id);
  return { id: u.id, name: u.name, email: u.email, roles: u.roles as Role[], programIds, mustChangePassword: u.mustChangePassword };
});

/** Every page and server action starts with this or requirePermission. */
export async function requireUser(opts?: { allowPasswordChange?: boolean }): Promise<CurrentUser> {
  const u = await getCurrentUser();
  if (!u) redirect("/login");
  if (u.mustChangePassword && !opts?.allowPasswordChange) redirect("/account?first=1");
  return u;
}

/** Users without the permission get 404, so they cannot tell the page exists (MASTER_PROMPT Section 9). */
export async function requirePermission(p: Permission): Promise<CurrentUser> {
  const u = await requireUser();
  if (!can(u.roles, p)) notFound();
  return u;
}

/** Like requirePermission, for per-program permissions (e.g. a Program Chair editing another program's map gets 404). */
export async function requireProgramPermission(p: Permission, programId: number): Promise<CurrentUser> {
  const u = await requireUser();
  if (!canInProgram(u, p, programId)) notFound();
  return u;
}

/** Every page and action that shows or changes a section's students goes through this (MASTER_PROMPT Section 9). */
export async function requireStudentAccess(sectionId: number) {
  const user = await requireUser();
  const section = await getSection(getDb(), sectionId);
  if (!section || !canSeeStudents(user, section)) notFound();
  return { user, section };
}

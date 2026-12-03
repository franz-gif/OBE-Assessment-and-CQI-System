import { beforeEach, describe, expect, it } from "vitest";
import { testDb } from "@/test/db";
import type { DB } from "@/db";
import { listAudit } from "./audit";
import { getProgramIds, saveProgram } from "./programs";
import { changeOwnPassword, createUser, getUser, resetPassword, updateUser, verifyLogin } from "./users";

let db: DB;
let adminId: string;

beforeEach(async () => {
  db = await testDb();
  const r = await createUser(db, null, { email: "Admin@Example.edu ", name: "Admin", roles: ["admin"], password: "admin-pass-123" });
  if (!r.ok) throw new Error(r.error);
  adminId = r.value.id;
});

describe("users", () => {
  it("creates a user with a lower-case email and a hashed password, and audits it", async () => {
    const r = await createUser(db, adminId, { email: "Teacher@Example.edu", name: "T One", roles: ["faculty"], password: "teacher-pass-1" });
    expect(r.ok).toBe(true);
    const u = await getUser(db, r.ok ? r.value.id : "");
    expect(u?.email).toBe("teacher@example.edu");
    expect(u?.passwordHash).not.toContain("teacher-pass-1");
    expect(u?.mustChangePassword).toBe(true);
    const audit = await listAudit(db);
    expect(audit[0]).toMatchObject({ action: "user.create", entityId: u?.id });
    expect(JSON.stringify(audit)).not.toContain("teacher-pass-1");
  });

  it("rejects duplicates, bad emails, short passwords and empty roles", async () => {
    const base = { email: "x@example.edu", name: "X Person", roles: ["faculty"], password: "long-enough-1" };
    expect((await createUser(db, adminId, { ...base, email: "admin@example.edu" })).ok).toBe(false);
    expect((await createUser(db, adminId, { ...base, email: "not-an-email" })).ok).toBe(false);
    expect((await createUser(db, adminId, { ...base, password: "short" })).ok).toBe(false);
    expect((await createUser(db, adminId, { ...base, roles: [] })).ok).toBe(false);
    expect((await createUser(db, adminId, { ...base, roles: ["superuser"] })).ok).toBe(false);
  });

  it("verifies logins, ignoring email case, and refuses inactive users", async () => {
    expect(await verifyLogin(db, "ADMIN@example.edu", "admin-pass-123")).toMatchObject({ id: adminId, roles: ["admin"] });
    expect(await verifyLogin(db, "admin@example.edu", "wrong-password")).toBeNull();
    expect(await verifyLogin(db, "nobody@example.edu", "admin-pass-123")).toBeNull();

    const t = await createUser(db, adminId, { email: "t@example.edu", name: "T Two", roles: ["faculty"], password: "teacher-pass-2" });
    if (!t.ok) throw new Error(t.error);
    expect(await verifyLogin(db, "t@example.edu", "teacher-pass-2")).not.toBeNull();
    expect((await updateUser(db, adminId, t.value.id, { name: "T Two", roles: ["faculty"], active: false })).ok).toBe(true);
    expect(await verifyLogin(db, "t@example.edu", "teacher-pass-2")).toBeNull();

    const actions = (await listAudit(db)).map((a) => a.action);
    expect(actions).toContain("auth.login");
    expect(actions).toContain("auth.login_failed");
  });

  it("an admin cannot remove their own admin role or deactivate themself", async () => {
    expect((await updateUser(db, adminId, adminId, { name: "Admin", roles: ["faculty"], active: true })).ok).toBe(false);
    expect((await updateUser(db, adminId, adminId, { name: "Admin", roles: ["admin"], active: false })).ok).toBe(false);
    expect((await updateUser(db, adminId, adminId, { name: "Admin Renamed", roles: ["admin", "dean"], active: true })).ok).toBe(true);
  });

  it("password reset forces a change; changing it needs the current password", async () => {
    const t = await createUser(db, adminId, { email: "t3@example.edu", name: "T Three", roles: ["faculty"], password: "first-pass-123" });
    if (!t.ok) throw new Error(t.error);
    const id = t.value.id;
    expect((await changeOwnPassword(db, id, "wrong", "second-pass-123")).ok).toBe(false);
    expect((await changeOwnPassword(db, id, "first-pass-123", "first-pass-123")).ok).toBe(false);
    expect((await changeOwnPassword(db, id, "first-pass-123", "second-pass-123")).ok).toBe(true);
    expect((await getUser(db, id))?.mustChangePassword).toBe(false);

    expect((await resetPassword(db, adminId, id, "reset-pass-123")).ok).toBe(true);
    expect((await getUser(db, id))?.mustChangePassword).toBe(true);
    expect(await verifyLogin(db, "t3@example.edu", "reset-pass-123")).not.toBeNull();
  });

  it("getUser ignores ids that are not UUIDs", async () => {
    expect(await getUser(db, "1 OR 1=1")).toBeUndefined();
  });

  it("assigns programs on create and update, and leaves them alone when not given", async () => {
    const pr = await saveProgram(db, adminId, null, { code: "BSCS", name: "BS Computer Science", department: "", active: true });
    if (!pr.ok) throw new Error(pr.error);
    const r = await createUser(db, adminId, { email: "c@example.edu", name: "C Chair", roles: ["program_chair"], password: "long-enough-1", programIds: [pr.value.id, 999] });
    if (!r.ok) throw new Error(r.error);
    expect(await getProgramIds(db, r.value.id)).toEqual([pr.value.id]);
    expect((await updateUser(db, adminId, r.value.id, { name: "C Chair", roles: ["program_chair"], active: true })).ok).toBe(true);
    expect(await getProgramIds(db, r.value.id)).toEqual([pr.value.id]);
    expect((await updateUser(db, adminId, r.value.id, { name: "C Chair", roles: ["program_chair"], active: true, programIds: [] })).ok).toBe(true);
    expect(await getProgramIds(db, r.value.id)).toEqual([]);
  });
});

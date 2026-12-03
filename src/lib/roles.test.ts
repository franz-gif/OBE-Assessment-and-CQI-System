import { describe, expect, it } from "vitest";
import { can, canInProgram, PERMISSION_NAMES, ROLES, type Permission, type Role } from "./roles";

// The full matrix, written out so any policy change has to change this test too.
const EXPECTED: Record<Role, Permission[]> = {
  faculty: ["ratings.view", "curriculum.view"],
  so_chair: ["ratings.view", "curriculum.view"],
  program_chair: ["ratings.view", "curriculum.view", "curriculum.manage"],
  dean: ["audit.view", "ratings.view", "curriculum.view"],
  admin: ["users.manage", "settings.manage", "programs.manage", "audit.view", "curriculum.view", "curriculum.manage"],
};

describe("access policy", () => {
  for (const role of ROLES) {
    it(`${role} has exactly its permissions`, () => {
      const got = PERMISSION_NAMES.filter((p) => can([role], p)).sort();
      expect(got).toEqual([...EXPECTED[role]].sort());
    });
  }

  it("admin can never see student ratings (RA 10173)", () => {
    expect(can(["admin"], "ratings.view")).toBe(false);
  });

  it("multiple roles combine", () => {
    expect(can(["faculty", "admin"], "users.manage")).toBe(true);
    expect(can(["faculty", "admin"], "ratings.view")).toBe(true);
  });

  it("no roles means no access", () => {
    for (const p of PERMISSION_NAMES) expect(can([], p)).toBe(false);
  });

  it("Program Chairs manage only their own programs; Admin manages all", () => {
    const chair = { roles: ["program_chair", "faculty"] as Role[], programIds: [1] };
    expect(canInProgram(chair, "curriculum.manage", 1)).toBe(true);
    expect(canInProgram(chair, "curriculum.manage", 2)).toBe(false);
    expect(canInProgram(chair, "curriculum.view", 2)).toBe(true);
    expect(canInProgram({ roles: ["admin"], programIds: [] }, "curriculum.manage", 2)).toBe(true);
    expect(canInProgram({ roles: ["faculty"], programIds: [1] }, "curriculum.manage", 1)).toBe(false);
  });
});

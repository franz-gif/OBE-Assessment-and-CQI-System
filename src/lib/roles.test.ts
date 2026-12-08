import { describe, expect, it } from "vitest";
import { can, canInProgram, canSeeStudents, PERMISSION_NAMES, ROLES, type Permission, type Role } from "./roles";

// The full matrix, written out so any policy change has to change this test too.
const EXPECTED: Record<Role, Permission[]> = {
  faculty: ["ratings.view", "curriculum.view", "cqi.view"],
  so_chair: ["ratings.view", "results.view", "cqi.view", "curriculum.view", "plan.manage"],
  program_chair: ["ratings.view", "results.view", "cqi.view", "curriculum.view", "curriculum.manage", "sections.manage", "plan.manage", "templates.manage"],
  dean: ["audit.view", "terms.manage", "ratings.view", "results.view", "cqi.view", "curriculum.view", "curriculum.manage", "sections.manage", "plan.manage", "templates.manage"],
  admin: ["users.manage", "settings.manage", "programs.manage", "audit.view", "terms.manage", "curriculum.view", "curriculum.manage", "sections.manage", "plan.manage", "templates.manage"],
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
    expect(can(["admin"], "results.view")).toBe(false);
    expect(can(["admin"], "cqi.view")).toBe(false);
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
    expect(canInProgram({ roles: ["dean"], programIds: [] }, "curriculum.manage", 2)).toBe(true);
    expect(canInProgram({ roles: ["faculty"], programIds: [1] }, "curriculum.manage", 1)).toBe(false);
  });

  describe("student data (canSeeStudents)", () => {
    const section = { programId: 1, facultyId: "teacher-a" };
    const user = (roles: Role[], programIds: number[] = [1], id = "someone") => ({ id, roles, programIds });
    const cases: [string, ReturnType<typeof user>, boolean][] = [
      ["the section's own faculty", user(["faculty"], [1], "teacher-a"), true],
      ["another faculty in the program", user(["faculty"], [1], "teacher-b"), false],
      ["the program's SO Chair", user(["so_chair", "faculty"]), true],
      ["another program's SO Chair", user(["so_chair"], [2]), false],
      ["the program's Program Chair", user(["program_chair"]), true],
      ["another program's Program Chair", user(["program_chair"], [2]), false],
      ["the Dean", user(["dean"], []), true],
      ["the Admin", user(["admin"], [1]), false],
      ["no roles", user([], [1]), false],
    ];
    for (const [who, u, ok] of cases) it(`${ok ? "allows" : "refuses"} ${who}`, () => expect(canSeeStudents(u, section)).toBe(ok));
    it("an unassigned section is not visible to faculty", () => {
      expect(canSeeStudents(user(["faculty"], [1], "teacher-a"), { programId: 1, facultyId: null })).toBe(false);
    });
  });
});


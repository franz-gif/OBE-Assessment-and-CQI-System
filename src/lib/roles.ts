export const ROLES = ["faculty", "so_chair", "program_chair", "dean", "admin"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  faculty: "Faculty",
  so_chair: "SO Committee Chair",
  program_chair: "Program Chair",
  dean: "Dean",
  admin: "Admin",
};

// The access policy in one place. Every page and server action checks one of these.
const PERMISSIONS = {
  "users.manage": ["admin"],
  "settings.manage": ["admin"],
  "programs.manage": ["admin"],
  "audit.view": ["admin", "dean"],
  // SOs, PIs and the curriculum map hold no student data, so Admin may also manage them.
  // curriculum.manage is per program: see canInProgram.
  "curriculum.view": ["faculty", "so_chair", "program_chair", "dean", "admin"],
  "curriculum.manage": ["program_chair", "admin"],
  // Student ratings: never admin (RA 10173, MASTER_PROMPT Section 9). Faculty are limited to their own sections from Step 4.
  "ratings.view": ["faculty", "so_chair", "program_chair", "dean"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;
export const PERMISSION_NAMES = Object.keys(PERMISSIONS) as Permission[];

export function can(roles: readonly Role[], permission: Permission): boolean {
  const allowed: readonly Role[] = PERMISSIONS[permission];
  return roles.some((r) => allowed.includes(r));
}

// Per-program permissions: Program Chairs act only in the programs they are assigned to; Admin and Dean cover all programs.
const PROGRAM_SCOPED: ReadonlySet<Permission> = new Set<Permission>(["curriculum.manage"]);
const COLLEGE_WIDE: readonly Role[] = ["admin", "dean"];

export function canInProgram(u: { roles: readonly Role[]; programIds: readonly number[] }, permission: Permission, programId: number): boolean {
  if (!PROGRAM_SCOPED.has(permission)) return can(u.roles, permission);
  const allowed: readonly Role[] = PERMISSIONS[permission];
  return u.roles.some((r) => allowed.includes(r) && (COLLEGE_WIDE.includes(r) || u.programIds.includes(programId)));
}

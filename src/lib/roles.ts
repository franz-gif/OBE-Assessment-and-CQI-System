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
  "terms.manage": ["admin", "dean"],
  // SOs, PIs and the curriculum map hold no student data, so Admin may also manage them.
  // The *.manage permissions below are per program: see canInProgram. Viewing (curriculum.view) covers the
  // outcomes, map, section list and SO plans of every program; none of these show student data.
  "curriculum.view": ["faculty", "so_chair", "program_chair", "dean", "admin"],
  "curriculum.manage": ["program_chair", "dean", "admin"],
  "sections.manage": ["program_chair", "dean", "admin"],
  "plan.manage": ["so_chair", "program_chair", "dean", "admin"],
  // Student ratings: never admin (RA 10173, MASTER_PROMPT Section 9). Faculty are limited to their own sections from Step 4.
  "ratings.view": ["faculty", "so_chair", "program_chair", "dean"],
  // SO results pool every section's ratings: the program's SO Chair and Program Chair, and the Dean (canSeeProgramResults).
  "results.view": ["so_chair", "program_chair", "dean"],
  // CQI items: faculty see those of the courses they teach (cqiAccess); the rest as results.view.
  "cqi.view": ["faculty", "so_chair", "program_chair", "dean"],
  // Report templates hold no student data. Program Chairs: their programs; Admin and Dean: all, and college-wide.
  "templates.manage": ["program_chair", "dean", "admin"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;
export const PERMISSION_NAMES = Object.keys(PERMISSIONS) as Permission[];

export function can(roles: readonly Role[], permission: Permission): boolean {
  const allowed: readonly Role[] = PERMISSIONS[permission];
  return roles.some((r) => allowed.includes(r));
}

// Per-program permissions: Program Chairs act only in the programs they are assigned to; Admin and Dean cover all programs.
const PROGRAM_SCOPED: ReadonlySet<Permission> = new Set<Permission>(["curriculum.manage", "sections.manage", "plan.manage", "templates.manage"]);
const COLLEGE_WIDE: readonly Role[] = ["admin", "dean"];

export function canInProgram(u: { roles: readonly Role[]; programIds: readonly number[] }, permission: Permission, programId: number): boolean {
  if (!PROGRAM_SCOPED.has(permission)) return can(u.roles, permission);
  const allowed: readonly Role[] = PERMISSIONS[permission];
  return u.roles.some((r) => allowed.includes(r) && (COLLEGE_WIDE.includes(r) || u.programIds.includes(programId)));
}

/**
 * The one check for student data (names now, ratings from Step 4), MASTER_PROMPT Section 9: the section's own
 * faculty, the program's SO Chair and Program Chair, and the Dean. Never the Admin role by itself (RA 10173).
 */
export function canSeeStudents(
  u: { id: string; roles: readonly Role[]; programIds: readonly number[] },
  section: { programId: number; facultyId: string | null },
): boolean {
  if (section.facultyId !== null && section.facultyId === u.id) return true;
  if (u.roles.includes("dean")) return true;
  return u.roles.some((r) => (r === "so_chair" || r === "program_chair") && u.programIds.includes(section.programId));
}

/** SO results and snapshots (all sections of a program pooled): canSeeStudents for the program as a whole. */
export const canSeeProgramResults = (u: { id: string; roles: readonly Role[]; programIds: readonly number[] }, programId: number) =>
  canSeeStudents(u, { programId, facultyId: null });

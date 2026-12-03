import { sql } from "drizzle-orm";
import { boolean, integer, jsonb, pgEnum, pgTable, text, timestamp, uuid, bigserial, index, serial, primaryKey } from "drizzle-orm/pg-core";
import { ROLES } from "../lib/roles";

export const roleEnum = pgEnum("role", ROLES);

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(), // stored lower-case
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  roles: roleEnum("roles").array().notNull().default(sql`'{}'::role[]`),
  active: boolean("active").notNull().default(true),
  mustChangePassword: boolean("must_change_password").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
});

export type DocumentCodes = {
  soReport?: string;
  cqiForm?: string;
  cqiRevision?: string;
  curriculumMap?: string;
};

// One row (id = 1). Names, codes and logo are settings so other campuses and programs can reuse the system.
export const institutionSettings = pgTable("institution_settings", {
  id: integer("id").primaryKey().default(1),
  institutionName: text("institution_name").notNull(),
  campus: text("campus").notNull().default(""),
  college: text("college").notNull(),
  department: text("department").notNull().default(""),
  programName: text("program_name").notNull(),
  programCode: text("program_code").notNull(),
  logo: text("logo"), // data URL (PNG/JPEG, size-limited); Vercel has no persistent disk
  documentCodes: jsonb("document_codes").$type<DocumentCodes>().notNull().default({}),
  // Names printed under the curriculum map (imported from the map DOCX); printing is off unless switched on.
  mapNames: text("map_names").array().notNull().default(sql`'{}'::text[]`),
  printMapNames: boolean("print_map_names").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  updatedBy: uuid("updated_by").references(() => users.id),
});

export const auditLog = pgTable(
  "audit_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    actorId: uuid("actor_id").references(() => users.id),
    action: text("action").notNull(),
    entity: text("entity"),
    entityId: text("entity_id"),
    meta: jsonb("meta").$type<Record<string, unknown>>(),
  },
  (t) => [index("audit_log_at_idx").on(t.at)],
);

export const studentOutcomes = pgTable("student_outcomes", {
  id: serial("id").primaryKey(),
  number: integer("number").notNull().unique(),
  statement: text("statement").notNull(),
});

// PI sets change between terms (SO 4, SO 6), so old indicators are kept inactive instead of deleted:
// old reports and plans still point at them.
export const performanceIndicators = pgTable(
  "performance_indicators",
  {
    id: serial("id").primaryKey(),
    soId: integer("so_id").notNull().references(() => studentOutcomes.id, { onDelete: "cascade" }),
    code: text("code"), // e.g. 2.1.a; some PIs have none
    statement: text("statement").notNull(),
    sort: integer("sort").notNull().default(0),
    active: boolean("active").notNull().default(true),
    note: text("note").notNull().default(""), // e.g. "Used in 1st Sem SY 2025-2026"
  },
  (t) => [index("pi_so_idx").on(t.soId)],
);

export const MAP_LEVELS = ["I", "E", "D"] as const;
export const mapLevelEnum = pgEnum("map_level", MAP_LEVELS);

export const courses = pgTable("courses", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(), // normalized: "CIT 403"
  title: text("title").notNull(),
  yearGroup: text("year_group").notNull(), // "1st Year, 1st Sem", "Elective Track 2", ...
  sort: integer("sort").notNull().default(0),
  syllabusUrl: text("syllabus_url"),
  wlapUrl: text("wlap_url"),
  labManualUrl: text("lab_manual_url"),
});

export const curriculumMap = pgTable(
  "curriculum_map",
  {
    courseId: integer("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
    soId: integer("so_id").notNull().references(() => studentOutcomes.id, { onDelete: "cascade" }),
    level: mapLevelEnum("level").notNull(),
  },
  (t) => [primaryKey({ columns: [t.courseId, t.soId] })],
);

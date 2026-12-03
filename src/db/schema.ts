import { sql } from "drizzle-orm";
import { boolean, integer, jsonb, pgEnum, pgTable, text, timestamp, uuid, bigserial, index } from "drizzle-orm/pg-core";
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

import { sql } from "drizzle-orm";
import { boolean, customType, doublePrecision, integer, jsonb, pgEnum, pgTable, text, timestamp, uuid, bigserial, index, serial, primaryKey, unique, foreignKey } from "drizzle-orm/pg-core";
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

// When results create CQI items automatically (MASTER_PROMPT Step 7): a PI with Unsatisfactory ratings, and/or a
// PI where at least atThresholdPct % of the students were rated exactly at the threshold.
export type CqiRules = { unsatisfactory: boolean; atThresholdPct: number };
export const DEFAULT_CQI_RULES: CqiRules = { unsatisfactory: true, atThresholdPct: 40 };

// One row (id = 1). Names, codes and logo are settings so other campuses can reuse the system.
export const institutionSettings = pgTable("institution_settings", {
  id: integer("id").primaryKey().default(1),
  institutionName: text("institution_name").notNull(),
  campus: text("campus").notNull().default(""),
  college: text("college").notNull(),
  logo: text("logo"), // data URL (PNG/JPEG, size-limited); Vercel has no persistent disk
  documentCodes: jsonb("document_codes").$type<DocumentCodes>().notNull().default({}),
  cqiRules: jsonb("cqi_rules").$type<CqiRules>().notNull().default(DEFAULT_CQI_RULES),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  updatedBy: uuid("updated_by").references(() => users.id),
});

// Each program (BSIT, BSCS, ...) has its own SOs, PIs, curriculum map and, later, sections and reports.
export const programs = pgTable("programs", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(), // "BSIT"
  name: text("name").notNull(),
  department: text("department").notNull().default(""),
  active: boolean("active").notNull().default(true),
  // Names printed under the curriculum map (imported from the map DOCX); printing is off unless switched on.
  mapNames: text("map_names").array().notNull().default(sql`'{}'::text[]`),
  printMapNames: boolean("print_map_names").notNull().default(false),
});

// The programs a user works in. Program Chairs and SO Chairs act only in these; Admin and Dean cover every program.
export const userPrograms = pgTable(
  "user_programs",
  {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    programId: integer("program_id").notNull().references(() => programs.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.programId] })],
);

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

export const studentOutcomes = pgTable(
  "student_outcomes",
  {
    id: serial("id").primaryKey(),
    programId: integer("program_id").notNull().references(() => programs.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    statement: text("statement").notNull(),
  },
  (t) => [unique("student_outcomes_program_number").on(t.programId, t.number)],
);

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
    // Descriptors for ratings 1-6 (index 0 = rating 1); null means the plain scale labels.
    rubric: text("rubric").array(),
  },
  (t) => [index("pi_so_idx").on(t.soId)],
);

export const MAP_LEVELS = ["I", "E", "D"] as const;
export const mapLevelEnum = pgEnum("map_level", MAP_LEVELS);

// A course belongs to one program's map; a shared course (e.g. a GE course) appears once in each program.
export const courses = pgTable(
  "courses",
  {
    id: serial("id").primaryKey(),
    programId: integer("program_id").notNull().references(() => programs.id, { onDelete: "cascade" }),
    code: text("code").notNull(), // normalized: "CIT 403"
    title: text("title").notNull(),
    yearGroup: text("year_group").notNull(), // "1st Year, 1st Sem", "Elective Track 2", ...
    sort: integer("sort").notNull().default(0),
    syllabusUrl: text("syllabus_url"),
    wlapUrl: text("wlap_url"),
    labManualUrl: text("lab_manual_url"),
  },
  (t) => [unique("courses_program_code").on(t.programId, t.code)],
);

export const curriculumMap = pgTable(
  "curriculum_map",
  {
    courseId: integer("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
    soId: integer("so_id").notNull().references(() => studentOutcomes.id, { onDelete: "cascade" }),
    level: mapLevelEnum("level").notNull(),
  },
  (t) => [primaryKey({ columns: [t.courseId, t.soId] })],
);

// ---- Step 3: terms, sections, rosters, SO assessment plans ----

export const SEMESTERS = ["1st Semester", "2nd Semester", "Summer"] as const;
export const semesterEnum = pgEnum("semester", SEMESTERS);

// Terms are college-wide; sections and plans belong to a program through their course or SO.
export const terms = pgTable(
  "terms",
  {
    id: serial("id").primaryKey(),
    semester: semesterEnum("semester").notNull(),
    schoolYear: text("school_year").notNull(), // "2025-2026"
    isCurrent: boolean("is_current").notNull().default(false),
  },
  (t) => [unique("terms_semester_year").on(t.semester, t.schoolYear)],
);

export const sections = pgTable(
  "sections",
  {
    id: serial("id").primaryKey(),
    termId: integer("term_id").notNull().references(() => terms.id, { onDelete: "restrict" }),
    // restrict: a course with sections (and, later, ratings) cannot be deleted from the map.
    courseId: integer("course_id").notNull().references(() => courses.id, { onDelete: "restrict" }),
    name: text("name").notNull(), // as the school names it: "Section 1", "S1", "IT41S1"
    facultyId: uuid("faculty_id").references(() => users.id, { onDelete: "set null" }),
    // Set when the faculty submits the ratings; ratings are then read-only until reopened.
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    submittedBy: uuid("submitted_by").references(() => users.id, { onDelete: "set null" }),
    // Step 8, CO assessment: a student meets a CO at >= coPassing %; the CO is met when >= coTarget % of students do.
    coPassing: integer("co_passing").notNull().default(70),
    coTarget: integer("co_target").notNull().default(70),
    coAnalysis: text("co_analysis").notNull().default(""),
    coActions: text("co_actions").notNull().default(""),
  },
  (t) => [unique("sections_term_course_name").on(t.termId, t.courseId, t.name), index("sections_faculty_idx").on(t.facultyId)],
);

// Minimum personal data (RA 10173): student number and name only.
export const students = pgTable("students", {
  id: serial("id").primaryKey(),
  studentNo: text("student_no").notNull().unique(),
  name: text("name").notNull(), // "SURNAME, FIRST M."
});

export const enrollments = pgTable(
  "enrollments",
  {
    sectionId: integer("section_id").notNull().references(() => sections.id, { onDelete: "cascade" }),
    studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
    sort: integer("sort").notNull().default(0), // roster order
  },
  (t) => [primaryKey({ columns: [t.sectionId, t.studentId] })],
);

export type Signatory = { label: string; name: string; title: string };

// One plan per SO per term (the SO fixes the program).
export const soPlans = pgTable(
  "so_plans",
  {
    id: serial("id").primaryKey(),
    termId: integer("term_id").notNull().references(() => terms.id, { onDelete: "restrict" }),
    soId: integer("so_id").notNull().references(() => studentOutcomes.id, { onDelete: "restrict" }),
    targetPct: doublePrecision("target_pct").notNull().default(80),
    expectedMeanPct: doublePrecision("expected_mean_pct").notNull().default(80),
    targetSource: text("target_source").notNull().default(""), // e.g. "IT Assessment Plan, SY 2025-2026"
    signatories: jsonb("signatories").$type<Signatory[]>().notNull().default([]),
  },
  (t) => [unique("so_plans_term_so").on(t.termId, t.soId)],
);

// A source of assessment: a course, or one section of it (2nd Sem SO 4), with its level of importance X.
export const planSources = pgTable("plan_sources", {
  id: serial("id").primaryKey(),
  planId: integer("plan_id").notNull().references(() => soPlans.id, { onDelete: "cascade" }),
  courseId: integer("course_id").notNull().references(() => courses.id, { onDelete: "restrict" }),
  label: text("label").notNull().default(""), // optional override, e.g. "CBS 404A – Section 1"
  x: doublePrecision("x").notNull(),
  sort: integer("sort").notNull().default(0),
});

export const planSourceSections = pgTable(
  "plan_source_sections",
  {
    sourceId: integer("source_id").notNull().references(() => planSources.id, { onDelete: "cascade" }),
    sectionId: integer("section_id").notNull().references(() => sections.id, { onDelete: "cascade" }),
    included: boolean("included").notNull().default(true),
    excludedReason: text("excluded_reason").notNull().default(""), // printed in the report's CQI actions
  },
  (t) => [primaryKey({ columns: [t.sourceId, t.sectionId] })],
);

// The PI set and weights W per source (sources may use different PI sets: 2nd Sem SO 6).
export const planSourcePis = pgTable(
  "plan_source_pis",
  {
    sourceId: integer("source_id").notNull().references(() => planSources.id, { onDelete: "cascade" }),
    piId: integer("pi_id").notNull().references(() => performanceIndicators.id, { onDelete: "restrict" }),
    weight: doublePrecision("weight").notNull(), // exact (1/3 stays 1/3; the report prints 0.33)
    sort: integer("sort").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.sourceId, t.piId] })],
);

// ---- Step 4: ratings ----

// One rating per student per PI per section, 1-6 with at most two decimals (RATING_DECIMALS). A missing row = not rated (excluded from n).
// Removing a student from the section (the enrollment) removes their ratings in that section.
export const ratings = pgTable(
  "ratings",
  {
    sectionId: integer("section_id").notNull(),
    studentId: integer("student_id").notNull(),
    piId: integer("pi_id").notNull().references(() => performanceIndicators.id, { onDelete: "restrict" }),
    value: doublePrecision("value").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
  },
  (t) => [
    primaryKey({ columns: [t.sectionId, t.studentId, t.piId] }),
    foreignKey({ columns: [t.sectionId, t.studentId], foreignColumns: [enrollments.sectionId, enrollments.studentId] }).onDelete("cascade"),
  ],
);

// ---- Step 5: result snapshots ----

// A frozen copy of everything one SO result is computed from (sources, X, W, PIs and each student's number, name
// and ratings), so a report can be reproduced exactly later. Later changes never alter it; when the live data
// no longer hashes the same, the snapshot is shown as "out of date". data: SoData in src/server/results.ts.
export const soSnapshots = pgTable("so_snapshots", {
  id: serial("id").primaryKey(),
  planId: integer("plan_id").notNull().references(() => soPlans.id, { onDelete: "restrict" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  hash: text("hash").notNull(),
  data: jsonb("data").notNull(),
});

// ---- Step 6: SO Assessment Reports ----

export const reportStatusEnum = pgEnum("report_status", ["draft", "reviewed", "approved"]);

// One report per SO plan. Draft and Reviewed reports show the live data; approving freezes a snapshot, and the
// approved report is always generated from it. narratives: Narratives (src/lib/so-report.ts).
export const soReports = pgTable("so_reports", {
  id: serial("id").primaryKey(),
  planId: integer("plan_id").notNull().unique().references(() => soPlans.id, { onDelete: "restrict" }),
  status: reportStatusEnum("status").notNull().default("draft"),
  narratives: jsonb("narratives").notNull().default({}),
  draftedBy: text("drafted_by").notNull().default(""), // "demo" or "ai" while nobody has edited the draft; "" after
  snapshotId: integer("snapshot_id").references(() => soSnapshots.id, { onDelete: "restrict" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
  reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  approvedBy: uuid("approved_by").references(() => users.id, { onDelete: "set null" }),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  approvedCqiActions: jsonb("approved_cqi_actions").$type<string[]>(), // CQI items' particulars, frozen at approval
  // The uploaded template version in use at approval (null: built-in); approved reports are always generated with it.
  approvedTemplateId: integer("approved_template_id"),
});

export const soReportComments = pgTable("so_report_comments", {
  id: serial("id").primaryKey(),
  reportId: integer("report_id").notNull().references(() => soReports.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---- Step 7: CQI ----

export const CQI_SOURCES = ["student_outcome", "competition", "accreditation", "advisory_board", "benchmarking", "linkage", "others"] as const;
export type CqiSource = (typeof CQI_SOURCES)[number];
export const cqiStatusEnum = pgEnum("cqi_status", ["prepared", "endorsed", "recommended", "approved", "implemented", "evaluated"]);
export const cqiActionEnum = pgEnum("cqi_action", ["approval", "disapproval", "revision", "deferment"]);

/** The result that triggered an automatic item: display strings for the form, numbers for "closing the loop". */
export type CqiBaseline = {
  kind: "so" | "course" | "pi";
  term: string;
  so: { number: number; statement: string };
  course?: { id: number; code: string; title: string; label: string };
  pi?: { id: number; ref: string; statement: string };
  shown: Record<string, string>; // e.g. { doa: "75.00%", target: "80%" }
  values: Record<string, number>; // the same, as numbers (doa, meanPct, pct, unsat, atPct)
};

// One CQI form (TIP-QA-016). Automatic items carry ruleKey (unique: recomputing never duplicates them).
export const cqiItems = pgTable("cqi_items", {
  id: serial("id").primaryKey(),
  programId: integer("program_id").notNull().references(() => programs.id, { onDelete: "restrict" }),
  termId: integer("term_id").notNull().references(() => terms.id, { onDelete: "restrict" }),
  planId: integer("plan_id").references(() => soPlans.id, { onDelete: "set null" }),
  courseId: integer("course_id").references(() => courses.id, { onDelete: "set null" }),
  ruleKey: text("rule_key").unique(),
  title: text("title").notNull(),
  baseline: jsonb("baseline").$type<CqiBaseline>(),
  sources: text("sources").array().$type<CqiSource[]>().notNull().default(sql`'{}'::text[]`),
  othersSpecify: text("others_specify").notNull().default(""),
  currentState: text("current_state").notNull().default(""),
  particulars: text("particulars").notNull().default(""),
  neededResources: text("needed_resources").notNull().default(""),
  targetDate: text("target_date").notNull().default(""),
  responsible: text("responsible").notNull().default(""),
  expectedOutcome: text("expected_outcome").notNull().default(""),
  draftedBy: text("drafted_by").notNull().default(""), // "demo" until a person saves the fields
  status: cqiStatusEnum("status").notNull().default("prepared"),
  recommendedAction: cqiActionEnum("recommended_action"),
  preparedBy: uuid("prepared_by").references(() => users.id, { onDelete: "set null" }),
  preparedAt: timestamp("prepared_at", { withTimezone: true }).notNull().defaultNow(),
  endorsedBy: uuid("endorsed_by").references(() => users.id, { onDelete: "set null" }),
  endorsedAt: timestamp("endorsed_at", { withTimezone: true }),
  recommendedBy: uuid("recommended_by").references(() => users.id, { onDelete: "set null" }),
  recommendedAt: timestamp("recommended_at", { withTimezone: true }),
  approvedBy: uuid("approved_by").references(() => users.id, { onDelete: "set null" }),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  implementedAt: timestamp("implemented_at", { withTimezone: true }),
  evaluatedBy: uuid("evaluated_by").references(() => users.id, { onDelete: "set null" }),
  evaluatedAt: timestamp("evaluated_at", { withTimezone: true }),
  effective: boolean("effective"),
  evaluationNote: text("evaluation_note").notNull().default(""),
  followUpOf: integer("follow_up_of"), // the earlier item that was not effective
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({ dataType: () => "bytea" });

// Evidence of implementation. shortcut: files live in the database (Vercel has no disk); move them to object
// storage if they grow past a few hundred MB in total.
export const cqiEvidence = pgTable("cqi_evidence", {
  id: serial("id").primaryKey(),
  itemId: integer("item_id").notNull().references(() => cqiItems.id, { onDelete: "cascade" }),
  fileName: text("file_name").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  data: bytea("data").notNull(),
  uploadedBy: uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
  uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---- Step 8: report templates and CO assessment ----

export const TEMPLATE_TYPES = ["so_report", "cqi_form", "curriculum_map", "co_report"] as const;
export const templateTypeEnum = pgEnum("template_type", TEMPLATE_TYPES);
export type TemplateType = (typeof TEMPLATE_TYPES)[number];

// Uploaded DOCX templates with {{placeholders}}. programId null = every program; a program's own active
// template wins over the college-wide one, which wins over the built-in layout. Versions are never edited.
export const reportTemplates = pgTable(
  "report_templates",
  {
    id: serial("id").primaryKey(),
    type: templateTypeEnum("type").notNull(),
    programId: integer("program_id").references(() => programs.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    fileName: text("file_name").notNull(),
    data: bytea("data").notNull(),
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    missing: text("missing").array().notNull().default(sql`'{}'::text[]`),
    active: boolean("active").notNull().default(false),
    uploadedBy: uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("report_templates_type_idx").on(t.type, t.programId)],
);

export const courseOutcomes = pgTable(
  "course_outcomes",
  {
    id: serial("id").primaryKey(),
    courseId: integer("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
    code: text("code").notNull(), // "CO1"
    statement: text("statement").notNull(),
  },
  (t) => [unique("course_outcomes_course_code").on(t.courseId, t.code)],
);

// An assessment (or rubric criterion) of one section, tagged to one CO. A task that covers two COs is entered
// as two criteria with their own points.
export const coAssessments = pgTable("co_assessments", {
  id: serial("id").primaryKey(),
  sectionId: integer("section_id").notNull().references(() => sections.id, { onDelete: "cascade" }),
  coId: integer("co_id").notNull().references(() => courseOutcomes.id, { onDelete: "restrict" }),
  name: text("name").notNull(),
  maxPoints: doublePrecision("max_points").notNull(),
});

// A missing row = not scored (that assessment is left out of the student's CO score).
export const coScores = pgTable(
  "co_scores",
  {
    sectionId: integer("section_id").notNull(),
    studentId: integer("student_id").notNull(),
    assessmentId: integer("assessment_id").notNull().references(() => coAssessments.id, { onDelete: "cascade" }),
    points: doublePrecision("points").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.assessmentId, t.studentId] }),
    foreignKey({ columns: [t.sectionId, t.studentId], foreignColumns: [enrollments.sectionId, enrollments.studentId] }).onDelete("cascade"),
  ],
);

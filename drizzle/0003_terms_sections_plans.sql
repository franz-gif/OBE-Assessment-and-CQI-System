CREATE TYPE "public"."semester" AS ENUM('1st Semester', '2nd Semester', 'Summer');--> statement-breakpoint
CREATE TABLE "enrollments" (
	"section_id" integer NOT NULL,
	"student_id" integer NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "enrollments_section_id_student_id_pk" PRIMARY KEY("section_id","student_id")
);
--> statement-breakpoint
CREATE TABLE "plan_source_pis" (
	"source_id" integer NOT NULL,
	"pi_id" integer NOT NULL,
	"weight" double precision NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "plan_source_pis_source_id_pi_id_pk" PRIMARY KEY("source_id","pi_id")
);
--> statement-breakpoint
CREATE TABLE "plan_source_sections" (
	"source_id" integer NOT NULL,
	"section_id" integer NOT NULL,
	"included" boolean DEFAULT true NOT NULL,
	"excluded_reason" text DEFAULT '' NOT NULL,
	CONSTRAINT "plan_source_sections_source_id_section_id_pk" PRIMARY KEY("source_id","section_id")
);
--> statement-breakpoint
CREATE TABLE "plan_sources" (
	"id" serial PRIMARY KEY NOT NULL,
	"plan_id" integer NOT NULL,
	"course_id" integer NOT NULL,
	"label" text DEFAULT '' NOT NULL,
	"x" double precision NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sections" (
	"id" serial PRIMARY KEY NOT NULL,
	"term_id" integer NOT NULL,
	"course_id" integer NOT NULL,
	"name" text NOT NULL,
	"faculty_id" uuid,
	CONSTRAINT "sections_term_course_name" UNIQUE("term_id","course_id","name")
);
--> statement-breakpoint
CREATE TABLE "so_plans" (
	"id" serial PRIMARY KEY NOT NULL,
	"term_id" integer NOT NULL,
	"so_id" integer NOT NULL,
	"target_pct" double precision DEFAULT 80 NOT NULL,
	"expected_mean_pct" double precision DEFAULT 80 NOT NULL,
	"target_source" text DEFAULT '' NOT NULL,
	"signatories" jsonb DEFAULT '[]'::jsonb NOT NULL,
	CONSTRAINT "so_plans_term_so" UNIQUE("term_id","so_id")
);
--> statement-breakpoint
CREATE TABLE "students" (
	"id" serial PRIMARY KEY NOT NULL,
	"student_no" text NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "students_student_no_unique" UNIQUE("student_no")
);
--> statement-breakpoint
CREATE TABLE "terms" (
	"id" serial PRIMARY KEY NOT NULL,
	"semester" "semester" NOT NULL,
	"school_year" text NOT NULL,
	"is_current" boolean DEFAULT false NOT NULL,
	CONSTRAINT "terms_semester_year" UNIQUE("semester","school_year")
);
--> statement-breakpoint
ALTER TABLE "performance_indicators" ADD COLUMN "rubric" text[];--> statement-breakpoint
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_section_id_sections_id_fk" FOREIGN KEY ("section_id") REFERENCES "public"."sections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_source_pis" ADD CONSTRAINT "plan_source_pis_source_id_plan_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."plan_sources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_source_pis" ADD CONSTRAINT "plan_source_pis_pi_id_performance_indicators_id_fk" FOREIGN KEY ("pi_id") REFERENCES "public"."performance_indicators"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_source_sections" ADD CONSTRAINT "plan_source_sections_source_id_plan_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."plan_sources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_source_sections" ADD CONSTRAINT "plan_source_sections_section_id_sections_id_fk" FOREIGN KEY ("section_id") REFERENCES "public"."sections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_sources" ADD CONSTRAINT "plan_sources_plan_id_so_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."so_plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_sources" ADD CONSTRAINT "plan_sources_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sections" ADD CONSTRAINT "sections_term_id_terms_id_fk" FOREIGN KEY ("term_id") REFERENCES "public"."terms"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sections" ADD CONSTRAINT "sections_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sections" ADD CONSTRAINT "sections_faculty_id_users_id_fk" FOREIGN KEY ("faculty_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "so_plans" ADD CONSTRAINT "so_plans_term_id_terms_id_fk" FOREIGN KEY ("term_id") REFERENCES "public"."terms"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "so_plans" ADD CONSTRAINT "so_plans_so_id_student_outcomes_id_fk" FOREIGN KEY ("so_id") REFERENCES "public"."student_outcomes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sections_faculty_idx" ON "sections" USING btree ("faculty_id");
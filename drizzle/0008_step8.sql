CREATE TYPE "public"."template_type" AS ENUM('so_report', 'cqi_form', 'curriculum_map', 'co_report');--> statement-breakpoint
CREATE TABLE "co_assessments" (
	"id" serial PRIMARY KEY NOT NULL,
	"section_id" integer NOT NULL,
	"co_id" integer NOT NULL,
	"name" text NOT NULL,
	"max_points" double precision NOT NULL
);
--> statement-breakpoint
CREATE TABLE "co_scores" (
	"section_id" integer NOT NULL,
	"student_id" integer NOT NULL,
	"assessment_id" integer NOT NULL,
	"points" double precision NOT NULL,
	CONSTRAINT "co_scores_assessment_id_student_id_pk" PRIMARY KEY("assessment_id","student_id")
);
--> statement-breakpoint
CREATE TABLE "course_outcomes" (
	"id" serial PRIMARY KEY NOT NULL,
	"course_id" integer NOT NULL,
	"code" text NOT NULL,
	"statement" text NOT NULL,
	CONSTRAINT "course_outcomes_course_code" UNIQUE("course_id","code")
);
--> statement-breakpoint
CREATE TABLE "report_templates" (
	"id" serial PRIMARY KEY NOT NULL,
	"type" "template_type" NOT NULL,
	"program_id" integer,
	"version" integer NOT NULL,
	"file_name" text NOT NULL,
	"data" "bytea" NOT NULL,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"missing" text[] DEFAULT '{}'::text[] NOT NULL,
	"active" boolean DEFAULT false NOT NULL,
	"uploaded_by" uuid,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sections" ADD COLUMN "co_passing" integer DEFAULT 70 NOT NULL;--> statement-breakpoint
ALTER TABLE "sections" ADD COLUMN "co_target" integer DEFAULT 70 NOT NULL;--> statement-breakpoint
ALTER TABLE "sections" ADD COLUMN "co_analysis" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "sections" ADD COLUMN "co_actions" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "so_reports" ADD COLUMN "approved_template_id" integer;--> statement-breakpoint
ALTER TABLE "co_assessments" ADD CONSTRAINT "co_assessments_section_id_sections_id_fk" FOREIGN KEY ("section_id") REFERENCES "public"."sections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "co_assessments" ADD CONSTRAINT "co_assessments_co_id_course_outcomes_id_fk" FOREIGN KEY ("co_id") REFERENCES "public"."course_outcomes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "co_scores" ADD CONSTRAINT "co_scores_assessment_id_co_assessments_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."co_assessments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "co_scores" ADD CONSTRAINT "co_scores_section_id_student_id_enrollments_section_id_student_id_fk" FOREIGN KEY ("section_id","student_id") REFERENCES "public"."enrollments"("section_id","student_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_outcomes" ADD CONSTRAINT "course_outcomes_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_templates" ADD CONSTRAINT "report_templates_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_templates" ADD CONSTRAINT "report_templates_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "report_templates_type_idx" ON "report_templates" USING btree ("type","program_id");
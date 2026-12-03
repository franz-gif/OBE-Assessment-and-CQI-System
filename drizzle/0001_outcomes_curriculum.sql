CREATE TYPE "public"."map_level" AS ENUM('I', 'E', 'D');--> statement-breakpoint
CREATE TABLE "courses" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"title" text NOT NULL,
	"year_group" text NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"syllabus_url" text,
	"wlap_url" text,
	"lab_manual_url" text,
	CONSTRAINT "courses_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "curriculum_map" (
	"course_id" integer NOT NULL,
	"so_id" integer NOT NULL,
	"level" "map_level" NOT NULL,
	CONSTRAINT "curriculum_map_course_id_so_id_pk" PRIMARY KEY("course_id","so_id")
);
--> statement-breakpoint
CREATE TABLE "performance_indicators" (
	"id" serial PRIMARY KEY NOT NULL,
	"so_id" integer NOT NULL,
	"code" text,
	"statement" text NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"note" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "student_outcomes" (
	"id" serial PRIMARY KEY NOT NULL,
	"number" integer NOT NULL,
	"statement" text NOT NULL,
	CONSTRAINT "student_outcomes_number_unique" UNIQUE("number")
);
--> statement-breakpoint
ALTER TABLE "institution_settings" ADD COLUMN "map_names" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "institution_settings" ADD COLUMN "print_map_names" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "curriculum_map" ADD CONSTRAINT "curriculum_map_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum_map" ADD CONSTRAINT "curriculum_map_so_id_student_outcomes_id_fk" FOREIGN KEY ("so_id") REFERENCES "public"."student_outcomes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "performance_indicators" ADD CONSTRAINT "performance_indicators_so_id_student_outcomes_id_fk" FOREIGN KEY ("so_id") REFERENCES "public"."student_outcomes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pi_so_idx" ON "performance_indicators" USING btree ("so_id");
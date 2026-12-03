CREATE TABLE "programs" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"department" text DEFAULT '' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"map_names" text[] DEFAULT '{}'::text[] NOT NULL,
	"print_map_names" boolean DEFAULT false NOT NULL,
	CONSTRAINT "programs_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "user_programs" (
	"user_id" uuid NOT NULL,
	"program_id" integer NOT NULL,
	CONSTRAINT "user_programs_user_id_program_id_pk" PRIMARY KEY("user_id","program_id")
);
--> statement-breakpoint
ALTER TABLE "courses" DROP CONSTRAINT "courses_code_unique";--> statement-breakpoint
ALTER TABLE "student_outcomes" DROP CONSTRAINT "student_outcomes_number_unique";--> statement-breakpoint
-- Existing data (single program) becomes the first program, taken from the old institution settings.
INSERT INTO "programs" ("code", "name", "department", "map_names", "print_map_names") SELECT "program_code", "program_name", "department", "map_names", "print_map_names" FROM "institution_settings" WHERE "id" = 1;--> statement-breakpoint
INSERT INTO "programs" ("code", "name", "department") SELECT 'BSIT', 'Bachelor of Science in Information Technology', 'Information Technology' WHERE NOT EXISTS (SELECT 1 FROM "programs") AND (EXISTS (SELECT 1 FROM "student_outcomes") OR EXISTS (SELECT 1 FROM "courses"));--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "program_id" integer;--> statement-breakpoint
ALTER TABLE "student_outcomes" ADD COLUMN "program_id" integer;--> statement-breakpoint
UPDATE "courses" SET "program_id" = (SELECT min("id") FROM "programs");--> statement-breakpoint
UPDATE "student_outcomes" SET "program_id" = (SELECT min("id") FROM "programs");--> statement-breakpoint
ALTER TABLE "courses" ALTER COLUMN "program_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "student_outcomes" ALTER COLUMN "program_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "user_programs" ADD CONSTRAINT "user_programs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_programs" ADD CONSTRAINT "user_programs_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "courses" ADD CONSTRAINT "courses_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_outcomes" ADD CONSTRAINT "student_outcomes_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Existing non-admin users work in that program.
INSERT INTO "user_programs" ("user_id", "program_id") SELECT u."id", p."id" FROM "users" u CROSS JOIN (SELECT min("id") AS "id" FROM "programs") p WHERE p."id" IS NOT NULL AND NOT ('admin' = ANY(u."roles"));--> statement-breakpoint
ALTER TABLE "institution_settings" DROP COLUMN "department";--> statement-breakpoint
ALTER TABLE "institution_settings" DROP COLUMN "program_name";--> statement-breakpoint
ALTER TABLE "institution_settings" DROP COLUMN "program_code";--> statement-breakpoint
ALTER TABLE "institution_settings" DROP COLUMN "map_names";--> statement-breakpoint
ALTER TABLE "institution_settings" DROP COLUMN "print_map_names";--> statement-breakpoint
ALTER TABLE "courses" ADD CONSTRAINT "courses_program_code" UNIQUE("program_id","code");--> statement-breakpoint
ALTER TABLE "student_outcomes" ADD CONSTRAINT "student_outcomes_program_number" UNIQUE("program_id","number");
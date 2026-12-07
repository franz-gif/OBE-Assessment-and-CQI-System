CREATE TABLE "ratings" (
	"section_id" integer NOT NULL,
	"student_id" integer NOT NULL,
	"pi_id" integer NOT NULL,
	"value" double precision NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "ratings_section_id_student_id_pi_id_pk" PRIMARY KEY("section_id","student_id","pi_id")
);
--> statement-breakpoint
ALTER TABLE "sections" ADD COLUMN "submitted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sections" ADD COLUMN "submitted_by" uuid;--> statement-breakpoint
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_pi_id_performance_indicators_id_fk" FOREIGN KEY ("pi_id") REFERENCES "public"."performance_indicators"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_section_id_student_id_enrollments_section_id_student_id_fk" FOREIGN KEY ("section_id","student_id") REFERENCES "public"."enrollments"("section_id","student_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sections" ADD CONSTRAINT "sections_submitted_by_users_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
CREATE TYPE "public"."cqi_action" AS ENUM('approval', 'disapproval', 'revision', 'deferment');--> statement-breakpoint
CREATE TYPE "public"."cqi_status" AS ENUM('prepared', 'endorsed', 'recommended', 'approved', 'implemented', 'evaluated');--> statement-breakpoint
CREATE TABLE "cqi_evidence" (
	"id" serial PRIMARY KEY NOT NULL,
	"item_id" integer NOT NULL,
	"file_name" text NOT NULL,
	"mime" text NOT NULL,
	"size" integer NOT NULL,
	"data" "bytea" NOT NULL,
	"uploaded_by" uuid,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cqi_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"program_id" integer NOT NULL,
	"term_id" integer NOT NULL,
	"plan_id" integer,
	"course_id" integer,
	"rule_key" text,
	"title" text NOT NULL,
	"baseline" jsonb,
	"sources" text[] DEFAULT '{}'::text[] NOT NULL,
	"others_specify" text DEFAULT '' NOT NULL,
	"current_state" text DEFAULT '' NOT NULL,
	"particulars" text DEFAULT '' NOT NULL,
	"needed_resources" text DEFAULT '' NOT NULL,
	"target_date" text DEFAULT '' NOT NULL,
	"responsible" text DEFAULT '' NOT NULL,
	"expected_outcome" text DEFAULT '' NOT NULL,
	"drafted_by" text DEFAULT '' NOT NULL,
	"status" "cqi_status" DEFAULT 'prepared' NOT NULL,
	"recommended_action" "cqi_action",
	"prepared_by" uuid,
	"prepared_at" timestamp with time zone DEFAULT now() NOT NULL,
	"endorsed_by" uuid,
	"endorsed_at" timestamp with time zone,
	"recommended_by" uuid,
	"recommended_at" timestamp with time zone,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"implemented_at" timestamp with time zone,
	"evaluated_by" uuid,
	"evaluated_at" timestamp with time zone,
	"effective" boolean,
	"evaluation_note" text DEFAULT '' NOT NULL,
	"follow_up_of" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cqi_items_rule_key_unique" UNIQUE("rule_key")
);
--> statement-breakpoint
ALTER TABLE "institution_settings" ADD COLUMN "cqi_rules" jsonb DEFAULT '{"unsatisfactory":true,"atThresholdPct":40}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "so_reports" ADD COLUMN "approved_cqi_actions" jsonb;--> statement-breakpoint
ALTER TABLE "cqi_evidence" ADD CONSTRAINT "cqi_evidence_item_id_cqi_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."cqi_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cqi_evidence" ADD CONSTRAINT "cqi_evidence_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cqi_items" ADD CONSTRAINT "cqi_items_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cqi_items" ADD CONSTRAINT "cqi_items_term_id_terms_id_fk" FOREIGN KEY ("term_id") REFERENCES "public"."terms"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cqi_items" ADD CONSTRAINT "cqi_items_plan_id_so_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."so_plans"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cqi_items" ADD CONSTRAINT "cqi_items_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cqi_items" ADD CONSTRAINT "cqi_items_prepared_by_users_id_fk" FOREIGN KEY ("prepared_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cqi_items" ADD CONSTRAINT "cqi_items_endorsed_by_users_id_fk" FOREIGN KEY ("endorsed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cqi_items" ADD CONSTRAINT "cqi_items_recommended_by_users_id_fk" FOREIGN KEY ("recommended_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cqi_items" ADD CONSTRAINT "cqi_items_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cqi_items" ADD CONSTRAINT "cqi_items_evaluated_by_users_id_fk" FOREIGN KEY ("evaluated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
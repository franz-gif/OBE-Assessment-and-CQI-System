CREATE TYPE "public"."report_status" AS ENUM('draft', 'reviewed', 'approved');--> statement-breakpoint
CREATE TABLE "so_report_comments" (
	"id" serial PRIMARY KEY NOT NULL,
	"report_id" integer NOT NULL,
	"user_id" uuid,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "so_reports" (
	"id" serial PRIMARY KEY NOT NULL,
	"plan_id" integer NOT NULL,
	"status" "report_status" DEFAULT 'draft' NOT NULL,
	"narratives" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"drafted_by" text DEFAULT '' NOT NULL,
	"snapshot_id" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	CONSTRAINT "so_reports_plan_id_unique" UNIQUE("plan_id")
);
--> statement-breakpoint
ALTER TABLE "so_report_comments" ADD CONSTRAINT "so_report_comments_report_id_so_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."so_reports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "so_report_comments" ADD CONSTRAINT "so_report_comments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "so_reports" ADD CONSTRAINT "so_reports_plan_id_so_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."so_plans"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "so_reports" ADD CONSTRAINT "so_reports_snapshot_id_so_snapshots_id_fk" FOREIGN KEY ("snapshot_id") REFERENCES "public"."so_snapshots"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "so_reports" ADD CONSTRAINT "so_reports_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "so_reports" ADD CONSTRAINT "so_reports_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "so_reports" ADD CONSTRAINT "so_reports_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
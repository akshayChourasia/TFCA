ALTER TABLE "issues" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "locked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "locked_by_id" uuid;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "printed_pdf" text;--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_locked_by_id_team_users_id_fk" FOREIGN KEY ("locked_by_id") REFERENCES "public"."team_users"("id") ON DELETE set null ON UPDATE no action;
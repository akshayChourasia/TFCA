CREATE TABLE "activity" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"issue_id" uuid,
	"user_id" uuid,
	"user_name" text NOT NULL,
	"kind" text NOT NULL,
	"summary" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" uuid,
	"snapshot" jsonb,
	"restored_at" timestamp with time zone,
	"restored_by_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "media_assets" ADD COLUMN "caption" text;--> statement-breakpoint
ALTER TABLE "media_assets" ADD COLUMN "credit" text;--> statement-breakpoint
ALTER TABLE "media_assets" ADD COLUMN "uploaded_by_id" uuid;--> statement-breakpoint
ALTER TABLE "activity" ADD CONSTRAINT "activity_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity" ADD CONSTRAINT "activity_issue_id_issues_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issues"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity" ADD CONSTRAINT "activity_user_id_team_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."team_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activity_org_time" ON "activity" USING btree ("org_id","created_at");--> statement-breakpoint
CREATE INDEX "activity_entity" ON "activity" USING btree ("entity_id");--> statement-breakpoint
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_uploaded_by_id_team_users_id_fk" FOREIGN KEY ("uploaded_by_id") REFERENCES "public"."team_users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "members" ADD COLUMN "name_hi" text;--> statement-breakpoint
ALTER TABLE "members" ADD COLUMN "sector" text;--> statement-breakpoint
ALTER TABLE "members" ADD COLUMN "household" text;--> statement-breakpoint
ALTER TABLE "members" ADD COLUMN "email" text;--> statement-breakpoint
ALTER TABLE "members" ADD COLUMN "emergency_name" text;--> statement-breakpoint
ALTER TABLE "members" ADD COLUMN "emergency_phone" text;--> statement-breakpoint
ALTER TABLE "members" ADD COLUMN "consent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "members" ADD COLUMN "consent_source" text;--> statement-breakpoint
ALTER TABLE "members" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "members" ADD COLUMN "update_token" text;--> statement-breakpoint
ALTER TABLE "members" ADD COLUMN "update_token_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "members" ADD COLUMN "self_updated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "members" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "members_update_token" ON "members" USING btree ("update_token");
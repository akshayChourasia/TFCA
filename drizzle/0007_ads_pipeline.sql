ALTER TABLE "ad_bookings" ADD COLUMN "artwork_width_px" integer;--> statement-breakpoint
ALTER TABLE "ad_bookings" ADD COLUMN "artwork_height_px" integer;--> statement-breakpoint
ALTER TABLE "ad_bookings" ADD COLUMN "follow_up_on" date;--> statement-breakpoint
ALTER TABLE "ad_bookings" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "ad_bookings" ADD COLUMN "proof_token" text;--> statement-breakpoint
ALTER TABLE "ad_bookings" ADD COLUMN "proof_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ad_bookings" ADD COLUMN "proof_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ad_bookings" ADD COLUMN "proof_decision" text;--> statement-breakpoint
ALTER TABLE "ad_bookings" ADD COLUMN "proof_decided_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ad_bookings" ADD COLUMN "proof_by_name" text;--> statement-breakpoint
ALTER TABLE "ad_bookings" ADD COLUMN "proof_comment" text;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "ad_target_inr" integer;--> statement-breakpoint
CREATE UNIQUE INDEX "bookings_proof_token" ON "ad_bookings" USING btree ("proof_token");
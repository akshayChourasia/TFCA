CREATE TYPE "public"."submission_source" AS ENUM('form', 'whatsapp', 'paper', 'email');--> statement-breakpoint
CREATE TABLE "submission_assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"content_id" uuid NOT NULL,
	"url" text NOT NULL,
	"file_name" text NOT NULL,
	"width_px" integer,
	"height_px" integer,
	"bytes" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "content_items" ADD COLUMN "number" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "content_items" ADD COLUMN "unit" text;--> statement-breakpoint
ALTER TABLE "content_items" ADD COLUMN "phone" text;--> statement-breakpoint
ALTER TABLE "content_items" ADD COLUMN "email" text;--> statement-breakpoint
ALTER TABLE "content_items" ADD COLUMN "language" text DEFAULT 'hi' NOT NULL;--> statement-breakpoint
ALTER TABLE "content_items" ADD COLUMN "source" "submission_source" DEFAULT 'form' NOT NULL;--> statement-breakpoint
ALTER TABLE "content_items" ADD COLUMN "original_body" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "content_items" ADD COLUMN "consent" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "content_items" ADD COLUMN "is_minor" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "content_items" ADD COLUMN "parent_name" text;--> statement-breakpoint
ALTER TABLE "content_items" ADD COLUMN "note" text;--> statement-breakpoint
ALTER TABLE "submission_assets" ADD CONSTRAINT "submission_assets_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submission_assets" ADD CONSTRAINT "submission_assets_content_id_content_items_id_fk" FOREIGN KEY ("content_id") REFERENCES "public"."content_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "submission_assets_content" ON "submission_assets" USING btree ("content_id");
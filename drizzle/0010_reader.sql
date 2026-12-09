ALTER TABLE "issues" ADD COLUMN "reader_token" text;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "reader_published_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "reader_include_directory" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "reader_views" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_reader_token_unique" UNIQUE("reader_token");
-- The schema always had these, but no migration ever made them.
CREATE TABLE IF NOT EXISTS "pending_event_admins" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slack_id" text NOT NULL,
	"granted_by_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
	"granted_at" timestamp DEFAULT now() NOT NULL,
	"claimed_by_id" uuid REFERENCES "users"("id") ON DELETE set null,
	"claimed_at" timestamp,
	"event_id" uuid NOT NULL REFERENCES "events"("id") ON DELETE cascade
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "pending_series_admins" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slack_id" text NOT NULL,
	"granted_by_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
	"granted_at" timestamp DEFAULT now() NOT NULL,
	"claimed_by_id" uuid REFERENCES "users"("id") ON DELETE set null,
	"claimed_at" timestamp,
	"series_id" uuid NOT NULL REFERENCES "series"("id") ON DELETE cascade
);

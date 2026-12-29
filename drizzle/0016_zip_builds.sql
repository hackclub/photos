CREATE TABLE "zip_builds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"fingerprint" text NOT NULL,
	"event_id" uuid,
	"user_id" uuid,
	"s3_key" text NOT NULL,
	"upload_id" text,
	"files" jsonb NOT NULL,
	"missing" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"part_bytes" integer,
	"bytes" bigint,
	"status" text DEFAULT 'building' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"ready_at" timestamp,
	"expires_at" timestamp NOT NULL,
	CONSTRAINT "zip_builds_fingerprint_unique" UNIQUE("fingerprint"),
	CONSTRAINT "zip_builds_s3_key_unique" UNIQUE("s3_key")
);
--> statement-breakpoint
CREATE TABLE "zip_pieces" (
	"build_id" uuid NOT NULL,
	"n" integer NOT NULL,
	"from_part" integer NOT NULL,
	"to_part" integer NOT NULL,
	"last" boolean DEFAULT false NOT NULL,
	"done" boolean DEFAULT false NOT NULL,
	"tries" integer DEFAULT 0 NOT NULL,
	"lease_until" timestamp with time zone,
	"etags" jsonb,
	"crcs" jsonb,
	CONSTRAINT "zip_pieces_build_id_n_pk" PRIMARY KEY("build_id","n")
);
--> statement-breakpoint
ALTER TABLE "zip_builds" ADD CONSTRAINT "zip_builds_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "zip_builds" ADD CONSTRAINT "zip_builds_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "zip_pieces" ADD CONSTRAINT "zip_pieces_build_id_zip_builds_id_fk" FOREIGN KEY ("build_id") REFERENCES "public"."zip_builds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "zip_builds_expires_at_idx" ON "zip_builds" USING btree ("expires_at");
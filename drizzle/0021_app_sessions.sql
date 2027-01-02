CREATE TABLE "app_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token" text NOT NULL,
	"user_id" uuid NOT NULL,
	"device" text NOT NULL,
	"push_token" text,
	"push_sandbox" boolean DEFAULT false NOT NULL,
	"last_used_at" timestamp DEFAULT now() NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "app_sessions_token_unique" UNIQUE("token"),
	CONSTRAINT "app_sessions_push_token_unique" UNIQUE("push_token")
);
--> statement-breakpoint
ALTER TABLE "app_sessions" ADD CONSTRAINT "app_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "app_sessions_user_idx" ON "app_sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "media_uploaded_at_idx" ON "media" USING btree ("uploaded_at");--> statement-breakpoint
CREATE INDEX "media_comments_created_idx" ON "media_comments" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "media_likes_created_idx" ON "media_likes" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "media_mentions_created_idx" ON "media_mentions" USING btree ("created_at");
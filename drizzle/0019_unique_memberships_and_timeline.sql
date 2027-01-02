-- A double click could save these twice. Keep the first of each.
DELETE FROM "comment_likes" a USING "comment_likes" b WHERE a."comment_id" = b."comment_id" AND a."user_id" = b."user_id" AND a.ctid > b.ctid;--> statement-breakpoint
DELETE FROM "media_likes" a USING "media_likes" b WHERE a."media_id" = b."media_id" AND a."user_id" = b."user_id" AND a.ctid > b.ctid;--> statement-breakpoint
DELETE FROM "event_participants" a USING "event_participants" b WHERE a."event_id" = b."event_id" AND a."user_id" = b."user_id" AND a.ctid > b.ctid;--> statement-breakpoint
DELETE FROM "event_admins" a USING "event_admins" b WHERE a."event_id" = b."event_id" AND a."user_id" = b."user_id" AND a.ctid > b.ctid;--> statement-breakpoint
DELETE FROM "series_admins" a USING "series_admins" b WHERE a."series_id" = b."series_id" AND a."user_id" = b."user_id" AND a.ctid > b.ctid;--> statement-breakpoint
DROP INDEX "event_participants_user_event_idx";--> statement-breakpoint
DROP INDEX "media_likes_user_media_idx";--> statement-breakpoint
DROP INDEX "media_likes_media_id_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "comment_likes_comment_user_key" ON "comment_likes" USING btree ("comment_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "event_admins_event_user_key" ON "event_admins" USING btree ("event_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "event_participants_event_user_key" ON "event_participants" USING btree ("event_id","user_id");--> statement-breakpoint
CREATE INDEX "media_timeline_idx" ON "media" USING btree (coalesce("taken_at", "uploaded_at") desc,"id" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "media_event_timeline_idx" ON "media" USING btree ("event_id",coalesce("taken_at", "uploaded_at") desc,"id" DESC NULLS FIRST);--> statement-breakpoint
CREATE UNIQUE INDEX "media_likes_media_user_key" ON "media_likes" USING btree ("media_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "series_admins_series_user_key" ON "series_admins" USING btree ("series_id","user_id");
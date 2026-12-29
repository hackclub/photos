ALTER TABLE "face_privacy_preferences" ALTER COLUMN "hide_ai_suggestions" SET DEFAULT true;--> statement-breakpoint
-- Guesses nobody confirmed were public by default. Private unless switched on.
UPDATE "face_privacy_preferences" SET "hide_ai_suggestions" = true;--> statement-breakpoint
-- API keys are kept as SHA-256 hashes from now on. Existing keys keep working.
UPDATE "api_keys" SET "key" = encode(sha256(convert_to("key", 'UTF8')), 'hex') WHERE "key" LIKE 'hcp\_%';

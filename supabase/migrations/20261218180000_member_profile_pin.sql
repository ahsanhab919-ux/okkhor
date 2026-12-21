-- Optional 4-digit Profile Lock PIN hash for member sub-profiles (P3 #8).
ALTER TABLE "public"."member_profiles"
  ADD COLUMN IF NOT EXISTS "pin_hash" text;

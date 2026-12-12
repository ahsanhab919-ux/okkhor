-- Auth verification-code invariant: at most one *active* code per (user, purpose).
--
-- The reset-collision fix scopes the session-less password-reset confirm to the named account's
-- newest code (`getLatestVerificationCode`), but the "one active code per (user, purpose)" rule was
-- only maintained by application flow (`issueVerificationCode` marks the prior code used before it
-- inserts). Two concurrent issues for one account could therefore leave two active codes. This
-- partial unique index makes the invariant a database-level guarantee, so `used_at IS NULL` is
-- unique per (user_id, purpose) and a racing second insert fails rather than creating a duplicate.
--
-- The `VerificationCodeRecord` doc already documents the invariant ("One record per (user, purpose):
-- a new issue marks the prior ones used, so only the latest code is redeemable"); this enforces it
-- where application code cannot.
--
-- Index-only change: the table's RLS policy and the `okkhor_app` grants already cover it, and a new
-- index inherits the table's privileges, so no RLS/GRANT block is re-issued here.

-- 1. Reconcile any pre-existing duplicates (from before this rule) so the unique index can build:
--    keep the newest active code per (user_id, purpose) and spend the rest.
WITH ranked AS (
  SELECT
    "id",
    row_number() OVER (
      PARTITION BY "user_id", "purpose"
      ORDER BY "created_at" DESC, "id" DESC
    ) AS rn
  FROM "public"."auth_verification_codes"
  WHERE "used_at" IS NULL
)
UPDATE "public"."auth_verification_codes" AS c
   SET "used_at" = now()
  FROM ranked
 WHERE c."id" = ranked."id"
   AND ranked.rn > 1;

-- 2. Enforce the invariant going forward.
CREATE UNIQUE INDEX IF NOT EXISTS "auth_verification_codes_user_purpose_active_idx"
  ON "public"."auth_verification_codes" USING btree ("user_id", "purpose")
  WHERE "used_at" IS NULL;

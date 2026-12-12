-- Staff account lifecycle markers (spec §6.4). Task 8 added `mustChangePassword` and `deactivatedAt`
-- to `UserProfile`; the in-memory driver persisted them with the record, but the postgres driver had
-- no columns, so a provisioned or deactivated account silently lost both markers on reload. This is
-- the additive backfill that makes the two drivers agree.
--
-- `must_change_password` is the invite flag a staff account carries until its first password change
-- (§6.4 step 1); `deactivated_at` is the deactivation stamp a kept-but-disabled account carries
-- (§6.4 step 4). The owner partial-unique index and the kind/tier CHECKs from the previous migration
-- are untouched.

ALTER TABLE public.auth_users
  ADD COLUMN "must_change_password" boolean NOT NULL DEFAULT false,
  ADD COLUMN "deactivated_at"       timestamptz;

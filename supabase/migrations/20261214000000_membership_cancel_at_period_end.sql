-- Membership cancellation at period end.
--
-- `memberships.cancel_at_period_end` records the member's intent to stop their membership when the
-- current access window ends instead of renewing it. Netflix's Membership screen exposes this as
-- "Cancel Membership": the member keeps access to the window they paid for, and the screen reads
-- "your membership ends on {date}" rather than a next charge. A fresh payment writes a new window
-- without the flag, so paying again clears a pending cancellation (`membership-service.ts`).
--
-- `memberships` already carries RLS, the `okkhor_app` ALL policy, and the per-role GRANT/REVOKE
-- block, so adding a column needs no further RLS, policy, or grant change.

ALTER TABLE "public"."memberships"
  ADD COLUMN "cancel_at_period_end" boolean NOT NULL DEFAULT false;

-- Membership payment hardening: webhook replay dedupe + refund concurrency control.
--
-- `membership_webhook_events` records the gateway's own event id per delivery so a replay of an
-- already-processed webhook is ignored instead of moving the payment a second time. The composite
-- primary key `(provider, event_id)` is the dedupe guard: an `INSERT … ON CONFLICT DO NOTHING`
-- reports whether this delivery claimed the event.
--
-- `membership_payments.refund_idempotency_key` stamps the refund attempt that claimed a payment.
-- It is written under a per-payment advisory lock and read back by the settle step, so two
-- concurrent refunds serialize and exactly one reaches the gateway.
--
-- Both mirror the schema conventions of the baseline (`membership_payments`, `qoe_sessions`): RLS
-- enabled, the `okkhor_app` ALL policy, and the per-role GRANT/REVOKE block — so the membership
-- module reads and writes through the same `okkhor_app` role as every other module.

CREATE TABLE "public"."membership_webhook_events" (
  "provider"    text                     NOT NULL,
  "event_id"    text                     NOT NULL,
  "received_at" timestamp with time zone NOT NULL,
  CONSTRAINT "membership_webhook_events_pkey" PRIMARY KEY (provider, event_id)
);

ALTER TABLE "public"."membership_webhook_events"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."membership_webhook_events" FROM "anon", "authenticated";

CREATE POLICY "membership_webhook_events_app_all" ON "public"."membership_webhook_events"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."membership_webhook_events" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."membership_webhook_events" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."membership_webhook_events" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."membership_webhook_events" TO "service_role";

ALTER TABLE "public"."membership_payments"
  ADD COLUMN "refund_idempotency_key" text;

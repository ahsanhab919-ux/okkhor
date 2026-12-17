-- Notification suppressions: a delivery destination that bounced or was complained about (reported by
-- the outbound gateway's signed webhook) or that an administrator blocked, so the notification fan-out
-- skips it and a known-bad contact point is never messaged again.
--
-- Mirrors the `payout_requests` table conventions — RLS enabled, the `okkhor_app` ALL policy, the
-- per-role GRANT/REVOKE block, and a newest-first lookup index — so the notifications module reads and
-- writes through the same `okkhor_app` role as every other module.
CREATE TABLE "public"."notification_suppressions" (
  "id"         text                     NOT NULL,
  "channel"    text                     NOT NULL,
  "address"    text                     NOT NULL,
  "reason"     text                     NOT NULL,
  "source"     text                     NOT NULL,
  "created_at" timestamp with time zone NOT NULL,
  CONSTRAINT "notification_suppressions_channel_check" CHECK ((channel IN ('email', 'sms'))),
  CONSTRAINT "notification_suppressions_reason_check" CHECK ((reason IN ('bounce', 'complaint', 'manual'))),
  CONSTRAINT "notification_suppressions_source_check" CHECK ((source IN ('webhook', 'admin'))),
  CONSTRAINT "notification_suppressions_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."notification_suppressions"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."notification_suppressions" FROM "anon", "authenticated";

-- `(channel, address)` is the suppression identity: one row per deliverable address, and the conflict
-- target of the idempotent upsert a retried webhook or a re-record performs.
CREATE UNIQUE INDEX notification_suppressions_channel_address_uidx ON public.notification_suppressions USING btree (channel, address);

-- The administrator list reads newest-first, tie-broken on id.
CREATE INDEX notification_suppressions_created_at_idx ON public.notification_suppressions USING btree (created_at DESC, id DESC);

CREATE POLICY "notification_suppressions_app_all" ON "public"."notification_suppressions"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."notification_suppressions" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."notification_suppressions" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."notification_suppressions" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."notification_suppressions" TO "service_role";

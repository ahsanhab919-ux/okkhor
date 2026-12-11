-- Payout requests: a scholar asks to withdraw their earnings and an administrator decides the queue.
--
-- Mirrors the `revenue_entries` table conventions from the baseline — RLS enabled, the `okkhor_app`
-- ALL policy, the per-role GRANT/REVOKE block, and a newest-first lookup index — so the payouts
-- module reads and writes through the same `okkhor_app` role as every other module.
CREATE TABLE "public"."payout_requests" (
  "id"                text                     NOT NULL,
  "scholar_id"        text                     NOT NULL,
  "amount"            integer                  NOT NULL,
  "method"            text                     NOT NULL,
  "account_reference" text                     NOT NULL,
  "status"            text                     NOT NULL,
  "note"              text,
  "requested_at"      timestamp with time zone NOT NULL,
  "decided_by"        text,
  "decided_at"        timestamp with time zone,
  "updated_at"        timestamp with time zone NOT NULL,
  CONSTRAINT "payout_requests_amount_positive" CHECK ((amount > 0)),
  CONSTRAINT "payout_requests_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."payout_requests"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."payout_requests" FROM "anon", "authenticated";

CREATE INDEX payout_requests_scholar_requested_idx ON public.payout_requests USING btree (scholar_id, requested_at DESC, id DESC);

CREATE POLICY "payout_requests_app_all" ON "public"."payout_requests"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."payout_requests" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."payout_requests" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."payout_requests" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."payout_requests" TO "service_role";

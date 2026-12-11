-- Playback QoE + delivered-minutes telemetry (TQ §6.6).
--
-- `qoe_sessions` is the raw, 90-day session measurement; `qoe_rollup_minute` / `qoe_rollup_hour` are
-- the indefinite aggregates the admin dashboard reads. Each mirrors the schema conventions of the
-- baseline (`revenue_entries`, `payout_requests`): RLS enabled, the `okkhor_app` ALL policy, the
-- per-role GRANT/REVOKE block, and a lookup index — so the analytics module reads and writes through
-- the same `okkhor_app` role as every other module.
--
-- The rollup `episode_id` is `NOT NULL`: a platform-wide row is stored under the sentinel
-- `E'\\x00platform'` (TQ repository `PLATFORM_EPISODE_SENTINEL`) because Postgres treats `NULL`s as
-- distinct inside a unique key, which would let a platform row be inserted more than once.

CREATE TABLE "public"."qoe_sessions" (
  "id"                 text                     NOT NULL,
  "user_id"            text,
  "episode_id"         text,
  "lane"               text                     NOT NULL,
  "expected_lane"      text,
  "lane_mismatch"      boolean                  NOT NULL,
  "startup_ms"         double precision         NOT NULL,
  "played_seconds"     double precision         NOT NULL,
  "delivered_bytes"    double precision         NOT NULL,
  "rebuffer_count"     integer                  NOT NULL,
  "rebuffer_seconds"   double precision         NOT NULL,
  "rendition_height"   integer                  NOT NULL,
  "rendition_switches" integer                  NOT NULL,
  "failures"           integer                  NOT NULL,
  "completed"          boolean                  NOT NULL,
  "occurred_at"        timestamp with time zone NOT NULL,
  CONSTRAINT "qoe_sessions_lane_check" CHECK (lane IN ('hls', 'stream')),
  CONSTRAINT "qoe_sessions_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."qoe_sessions"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."qoe_sessions" FROM "anon", "authenticated";

CREATE INDEX qoe_sessions_occurred_idx ON public.qoe_sessions USING btree (occurred_at DESC, id DESC);
CREATE INDEX qoe_sessions_episode_occurred_idx ON public.qoe_sessions USING btree (episode_id, occurred_at DESC);

CREATE POLICY "qoe_sessions_app_all" ON "public"."qoe_sessions"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."qoe_sessions" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."qoe_sessions" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."qoe_sessions" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."qoe_sessions" TO "service_role";

CREATE TABLE "public"."qoe_rollup_minute" (
  "bucket_start"      timestamp with time zone NOT NULL,
  "lane"              text                     NOT NULL,
  "episode_id"        text                     NOT NULL,
  "sessions"          integer                  NOT NULL,
  "delivered_seconds" double precision         NOT NULL,
  "delivered_bytes"   double precision         NOT NULL,
  "rebuffer_count"    integer                  NOT NULL,
  "rebuffer_seconds"  double precision         NOT NULL,
  "failures"          integer                  NOT NULL,
  "completions"       integer                  NOT NULL,
  "mismatches"        integer                  NOT NULL,
  CONSTRAINT "qoe_rollup_minute_lane_check" CHECK (lane IN ('hls', 'stream')),
  CONSTRAINT "qoe_rollup_minute_pkey" PRIMARY KEY (bucket_start, lane, episode_id)
);

ALTER TABLE "public"."qoe_rollup_minute"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."qoe_rollup_minute" FROM "anon", "authenticated";

CREATE INDEX qoe_rollup_minute_bucket_idx ON public.qoe_rollup_minute USING btree (bucket_start DESC, lane);

CREATE POLICY "qoe_rollup_minute_app_all" ON "public"."qoe_rollup_minute"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."qoe_rollup_minute" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."qoe_rollup_minute" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."qoe_rollup_minute" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."qoe_rollup_minute" TO "service_role";

CREATE TABLE "public"."qoe_rollup_hour" (
  "bucket_start"      timestamp with time zone NOT NULL,
  "lane"              text                     NOT NULL,
  "episode_id"        text                     NOT NULL,
  "sessions"          integer                  NOT NULL,
  "delivered_seconds" double precision         NOT NULL,
  "delivered_bytes"   double precision         NOT NULL,
  "rebuffer_count"    integer                  NOT NULL,
  "rebuffer_seconds"  double precision         NOT NULL,
  "failures"          integer                  NOT NULL,
  "completions"       integer                  NOT NULL,
  "mismatches"        integer                  NOT NULL,
  CONSTRAINT "qoe_rollup_hour_lane_check" CHECK (lane IN ('hls', 'stream')),
  CONSTRAINT "qoe_rollup_hour_pkey" PRIMARY KEY (bucket_start, lane, episode_id)
);

ALTER TABLE "public"."qoe_rollup_hour"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."qoe_rollup_hour" FROM "anon", "authenticated";

CREATE INDEX qoe_rollup_hour_bucket_idx ON public.qoe_rollup_hour USING btree (bucket_start DESC, lane);

CREATE POLICY "qoe_rollup_hour_app_all" ON "public"."qoe_rollup_hour"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."qoe_rollup_hour" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."qoe_rollup_hour" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."qoe_rollup_hour" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."qoe_rollup_hour" TO "service_role";

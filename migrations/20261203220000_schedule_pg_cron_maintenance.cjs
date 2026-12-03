/* eslint-disable camelcase */

exports.shorthands = undefined;

// P5 Task 13 — proactive maintenance on the managed Supabase primary.
//
// pg_cron installs in the `postgres` database and its jobs are owned by the role that scheduled
// them (the owner role, `postgres`, via node-pg-migrate). Verified on PostgreSQL 17.12 / pg_cron
// 1.6.4 that a scheduled `VACUUM` job succeeds: pg_cron runs each job outside a transaction block,
// so plain VACUUM is accepted even though it would fail under an explicit BEGIN.
const HOT_TABLES = [
  "public.watch_progress",
  "public.notifications",
  "public.analytics_events",
  "public.auth_sessions",
  "public.community_threads",
  "public.community_replies",
  "public.media_transcode_jobs",
  "public.saved_items",
];

// 00:30 Asia/Dhaka (18:30 UTC), nightly.
const VACUUM_JOB = "okkhor-vacuum-analyze-nightly";
const VACUUM_SCHEDULE = "30 18 * * *";

// Sunday 01:00 Asia/Dhaka (19:00 UTC).
const REPORT_JOB = "okkhor-index-usage-weekly";
const REPORT_SCHEDULE = "0 19 * * 0";

exports.up = (pgm) => {
  pgm.sql(`CREATE EXTENSION IF NOT EXISTS pg_cron;`);

  pgm.createTable("maintenance_reports", {
    id: { type: "bigserial", primaryKey: true },
    job: { type: "text", notNull: true },
    payload: { type: "jsonb", notNull: true },
    captured_at: { type: "timestamptz", notNull: true, default: pgm.func("now()") },
  });
  // No okkhor_app grant and no policy: the report is operational and owner-only.
  pgm.sql(`ALTER TABLE public.maintenance_reports ENABLE ROW LEVEL SECURITY;`);

  pgm.sql(
    `SELECT cron.schedule('${VACUUM_JOB}', '${VACUUM_SCHEDULE}', $$VACUUM (ANALYZE) ${HOT_TABLES.join(
      ", "
    )}$$);`
  );

  pgm.sql(
    `SELECT cron.schedule('${REPORT_JOB}', '${REPORT_SCHEDULE}', $$
       INSERT INTO public.maintenance_reports (job, payload)
       SELECT 'index_usage', jsonb_agg(x)
       FROM (
         SELECT schemaname, relname AS table_name, indexrelname AS index_name,
                idx_scan, pg_relation_size(indexrelid) AS size_bytes
         FROM pg_stat_user_indexes
         WHERE schemaname = 'public'
         ORDER BY pg_relation_size(indexrelid) DESC
         LIMIT 50
       ) x;
     $$);`
  );
};

exports.down = (pgm) => {
  // The pg_cron extension is shared infrastructure and is intentionally left installed; only the
  // jobs this migration created are removed.
  pgm.sql(`
    DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = '${VACUUM_JOB}') THEN
        PERFORM cron.unschedule('${VACUUM_JOB}');
      END IF;
      IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = '${REPORT_JOB}') THEN
        PERFORM cron.unschedule('${REPORT_JOB}');
      END IF;
    END $$;
  `);
  pgm.dropTable("maintenance_reports");
};

/* eslint-disable camelcase */

exports.shorthands = undefined;

// (2d) Refresh-token reuse detection must still find rotated/revoked `auth_sessions` rows, so this
// job must retain them for at least this long. No scheduled statement here deletes those rows; the
// weekly report only reads them.
exports.SESSION_ROW_RETENTION_DAYS = 30;

// P5 Task 13 — proactive maintenance on the managed Supabase primary.
//
// pg_cron installs in the `postgres` database and its jobs are owned by the role that scheduled
// them (the owner role, `postgres`, via node-pg-migrate). Verified on PostgreSQL 17.12 / pg_cron
// 1.6.4 that a scheduled `VACUUM` job succeeds: pg_cron runs each job outside a transaction block,
// so plain VACUUM is accepted even though it would fail under an explicit BEGIN.
//
// The extension is not present on every Postgres — the vanilla `postgres:17-alpine` used by CI has
// no pg_cron — so installing it and scheduling the jobs is guarded by `pg_available_extensions`.
// `maintenance_reports` is always created; only the jobs are skipped where pg_cron is unavailable.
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
  pgm.createTable("maintenance_reports", {
    id: { type: "bigserial", primaryKey: true },
    job: { type: "text", notNull: true },
    payload: { type: "jsonb", notNull: true },
    captured_at: { type: "timestamptz", notNull: true, default: pgm.func("now()") },
  });
  // No okkhor_app grant and no policy: the report is operational and owner-only.
  pgm.sql(`ALTER TABLE public.maintenance_reports ENABLE ROW LEVEL SECURITY;`);

  pgm.sql(`
    DO $do$
    BEGIN
      IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron') THEN
        EXECUTE 'CREATE EXTENSION IF NOT EXISTS pg_cron';
      END IF;
    END
    $do$;
  `);

  pgm.sql(`
    DO $do$
    BEGIN
      IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        PERFORM cron.schedule('${VACUUM_JOB}', '${VACUUM_SCHEDULE}', $cron$VACUUM (ANALYZE) ${HOT_TABLES.join(
          ", "
        )}$cron$);

        PERFORM cron.schedule('${REPORT_JOB}', '${REPORT_SCHEDULE}', $cron$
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
        $cron$);
      END IF;
    END
    $do$;
  `);
};

exports.down = (pgm) => {
  // The pg_cron extension is shared infrastructure and is intentionally left installed; only the
  // jobs this migration created are removed.
  pgm.sql(`
    DO $do$
    BEGIN
      IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = '${VACUUM_JOB}') THEN
          PERFORM cron.unschedule('${VACUUM_JOB}');
        END IF;
        IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = '${REPORT_JOB}') THEN
          PERFORM cron.unschedule('${REPORT_JOB}');
        END IF;
      END IF;
    END
    $do$;
  `);
  pgm.dropTable("maintenance_reports");
};

/* eslint-disable camelcase */

// P1 corrective: 20261203140000_create_app_roles created the `okkhor_app` role and granted it
// table privileges, but on at least one environment (okkhor-qa) the GRANTs did not persist: the
// role exists with its 15s timeouts and the 34 `*_app_all` policies target it, yet `okkhor_app`
// holds zero table/sequence privileges. That makes the launch-plan §D item ("re-point DATABASE_URL
// to the least-privilege role") unworkable until the grants are restored.
//
// GRANT/REVOKE are idempotent, so this is safe to run where the grants already exist (CI, and
// okkhor-prod via the normal L4 `db:migrate`) and repairs okkhor-qa on the next deploy.

exports.shorthands = undefined;

const BUSINESS_TABLES = [
  "admin_tasks", "analytics_events", "announcements", "auth_password_resets",
  "auth_sessions", "auth_users", "community_replies", "community_reports",
  "community_thread_saves", "community_thread_votes", "community_threads",
  "content_items", "curriculum_units", "episode_caption_tracks",
  "episode_publishers", "episodes", "feedback_submissions",
  "journal_club_sessions", "media_assets", "media_batches",
  "media_transcode_jobs", "member_preferences", "membership_payments",
  "memberships", "notifications", "operational_calendar_actions",
  "operational_calendar_events", "revenue_entries", "saved_items",
  "scholar_verifications", "scholar_waitlist", "session_rsvps",
  "video_productions", "watch_progress",
];

exports.up = (pgm) => {
  // Role — normally created by 20261203140000; re-asserted idempotently.
  pgm.sql(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'okkhor_app') THEN
        CREATE ROLE okkhor_app LOGIN NOBYPASSRLS;
      END IF;
    END $$;
  `);

  pgm.sql(`GRANT USAGE ON SCHEMA public TO okkhor_app;`);

  for (const table of BUSINESS_TABLES) {
    pgm.sql(`GRANT SELECT, INSERT, UPDATE, DELETE ON public."${table}" TO okkhor_app;`);
  }

  pgm.sql(`GRANT SELECT ON public.schema_migrations TO okkhor_app;`);
  pgm.sql(`GRANT USAGE ON SEQUENCE public.schema_migrations_id_seq TO okkhor_app;`);

  // Re-assert the Supabase browser-role lockdown from 20261203160000. Guarded because the vanilla
  // `postgres:17-alpine` used by CI has no `anon`/`authenticated` roles — the loop is a no-op there.
  pgm.sql(`
    DO $do$
    DECLARE browser_role text;
    BEGIN
      FOR browser_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
        EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', browser_role);
        EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', browser_role);
        EXECUTE format('REVOKE ALL ON SCHEMA public FROM %I', browser_role);
      END LOOP;
    END
    $do$;
  `);
};

exports.down = () => {
  // Intentionally a no-op. This migration re-asserts a desired steady state (the okkhor_app grants
  // created by 20261203140000 and the lockdown from 20261203160000); reversing it would re-open the
  // exact gap it repairs. `db:migrate:redo` is therefore a safe re-assert rather than a revert.
};

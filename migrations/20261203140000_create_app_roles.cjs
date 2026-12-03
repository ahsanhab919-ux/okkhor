/* eslint-disable camelcase */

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
};

exports.down = (pgm) => {
  pgm.sql(`REVOKE ALL ON ALL TABLES IN SCHEMA public FROM okkhor_app;`);
  pgm.sql(`REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM okkhor_app;`);
  pgm.sql(`REVOKE USAGE ON SCHEMA public FROM okkhor_app;`);
  pgm.sql(`DROP ROLE IF EXISTS okkhor_app;`);
};

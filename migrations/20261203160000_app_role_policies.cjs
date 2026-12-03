/* eslint-disable camelcase */

exports.shorthands = undefined;

const POLICIES = [
  { table: "admin_tasks", select: true, write: true },
  { table: "analytics_events", select: true, write: true },
  { table: "announcements", select: true, write: true },
  { table: "auth_password_resets", select: true, write: true },
  { table: "auth_sessions", select: true, write: true },
  { table: "auth_users", select: true, write: true },
  { table: "community_replies", select: true, write: true },
  { table: "community_reports", select: true, write: true },
  { table: "community_thread_saves", select: true, write: true },
  { table: "community_thread_votes", select: true, write: true },
  { table: "community_threads", select: true, write: true },
  { table: "content_items", select: true, write: true },
  { table: "curriculum_units", select: true, write: true },
  { table: "episode_caption_tracks", select: true, write: true },
  { table: "episode_publishers", select: true, write: true },
  { table: "episodes", select: true, write: true },
  { table: "feedback_submissions", select: true, write: true },
  { table: "journal_club_sessions", select: true, write: true },
  { table: "media_assets", select: true, write: true },
  { table: "media_batches", select: true, write: true },
  { table: "media_transcode_jobs", select: true, write: true },
  { table: "member_preferences", select: true, write: true },
  { table: "membership_payments", select: true, write: true },
  { table: "memberships", select: true, write: true },
  { table: "notifications", select: true, write: true },
  { table: "operational_calendar_actions", select: true, write: true },
  { table: "operational_calendar_events", select: true, write: true },
  { table: "revenue_entries", select: true, write: true },
  { table: "saved_items", select: true, write: true },
  { table: "scholar_verifications", select: true, write: true },
  { table: "scholar_waitlist", select: true, write: true },
  { table: "session_rsvps", select: true, write: true },
  { table: "video_productions", select: true, write: true },
  { table: "watch_progress", select: true, write: true },
];

exports.up = (pgm) => {
  for (const { table, select, write } of POLICIES) {
    if (select) {
      pgm.sql(`CREATE POLICY "${table}_app_read" ON public."${table}"
        FOR SELECT TO okkhor_app USING (true);`);
    }
    if (write) {
      pgm.sql(`CREATE POLICY "${table}_app_write" ON public."${table}"
        FOR ALL TO okkhor_app USING (true) WITH CHECK (true);`);
    }
  }

  // Lock down the Supabase API roles entirely.
  pgm.sql(`REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;`);
  pgm.sql(`REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;`);
  pgm.sql(`REVOKE ALL ON SCHEMA public FROM anon, authenticated;`);
};

exports.down = (pgm) => {
  for (const { table } of POLICIES) {
    pgm.sql(`DROP POLICY IF EXISTS "${table}_app_read" ON public."${table}";`);
    pgm.sql(`DROP POLICY IF EXISTS "${table}_app_write" ON public."${table}";`);
  }
};

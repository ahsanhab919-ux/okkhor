/* eslint-disable camelcase */

// P1 follow-up: the initial policy pair created a `FOR SELECT` policy *and* a `FOR ALL` policy
// per table for `okkhor_app`. Because `FOR ALL` already covers SELECT, every table ended up with
// two permissive policies for SELECT, which the Supabase performance advisor flags as
// `multiple_permissive_policies`. This migration consolidates to a single permissive `FOR ALL`
// policy per table (`<table>_app_all`), preserving exactly the same effective access.

exports.shorthands = undefined;

const TABLES = [
  "admin_tasks",
  "analytics_events",
  "announcements",
  "auth_password_resets",
  "auth_sessions",
  "auth_users",
  "community_replies",
  "community_reports",
  "community_thread_saves",
  "community_thread_votes",
  "community_threads",
  "content_items",
  "curriculum_units",
  "episode_caption_tracks",
  "episode_publishers",
  "episodes",
  "feedback_submissions",
  "journal_club_sessions",
  "media_assets",
  "media_batches",
  "media_transcode_jobs",
  "member_preferences",
  "membership_payments",
  "memberships",
  "notifications",
  "operational_calendar_actions",
  "operational_calendar_events",
  "revenue_entries",
  "saved_items",
  "scholar_verifications",
  "scholar_waitlist",
  "session_rsvps",
  "video_productions",
  "watch_progress",
];

exports.up = (pgm) => {
  for (const table of TABLES) {
    // The FOR ALL policy is a superset of the FOR SELECT policy; drop the redundant one and give
    // the survivor an accurate name.
    pgm.sql(`DROP POLICY IF EXISTS "${table}_app_read" ON public."${table}";`);
    pgm.sql(`ALTER POLICY "${table}_app_write" ON public."${table}" RENAME TO "${table}_app_all";`);
  }
};

exports.down = (pgm) => {
  for (const table of TABLES) {
    pgm.sql(`ALTER POLICY "${table}_app_all" ON public."${table}" RENAME TO "${table}_app_write";`);
    pgm.sql(`CREATE POLICY "${table}_app_read" ON public."${table}"
      FOR SELECT TO okkhor_app USING (true);`);
  }
};

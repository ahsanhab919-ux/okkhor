/* eslint-disable camelcase */

// P2: normalise every timestamp column that is currently `text` (holding ISO-8601 strings) to
// `timestamptz`. `NULLIF(col, '')` guards against legacy empty strings, which `::timestamptz`
// would reject. The column list is the live audit of okkhor-qa (65 columns across 27 tables).

exports.shorthands = undefined;

const COLUMNS = {
  admin_tasks: ["created_at", "due_at", "updated_at"],
  analytics_events: ["occurred_at"],
  announcements: ["created_at", "updated_at"],
  auth_password_resets: ["created_at", "expires_at", "used_at"],
  auth_sessions: ["created_at", "expires_at", "revoked_at"],
  auth_users: ["created_at", "last_login_at", "password_updated_at", "updated_at"],
  community_replies: ["created_at", "moderated_at"],
  community_reports: ["created_at", "resolved_at"],
  community_thread_saves: ["saved_at"],
  community_thread_votes: ["created_at", "updated_at"],
  community_threads: ["created_at", "moderated_at", "updated_at"],
  content_items: ["created_at", "published_at", "reviewed_at", "submitted_at", "updated_at"],
  curriculum_units: ["created_at", "updated_at"],
  feedback_submissions: ["created_at"],
  journal_club_sessions: ["cancelled_at", "created_at", "scheduled_at", "updated_at"],
  media_assets: ["created_at", "uploaded_at"],
  media_batches: ["created_at", "published_at", "updated_at"],
  media_transcode_jobs: ["completed_at", "created_at", "started_at", "updated_at"],
  member_preferences: ["updated_at"],
  notifications: ["created_at", "read_at"],
  operational_calendar_actions: ["created_at"],
  operational_calendar_events: ["expires_at", "window_end", "window_start"],
  revenue_entries: ["recorded_at", "updated_at"],
  saved_items: ["saved_at"],
  scholar_verifications: ["created_at", "reviewed_at", "submitted_at", "updated_at"],
  session_rsvps: ["created_at", "updated_at"],
  video_productions: ["created_at", "updated_at"],
};

exports.up = (pgm) => {
  for (const [table, columns] of Object.entries(COLUMNS)) {
    for (const column of columns) {
      pgm.sql(
        `ALTER TABLE public."${table}"
           ALTER COLUMN "${column}" TYPE timestamptz
           USING NULLIF("${column}", '')::timestamptz;`,
      );
    }
  }
};

exports.down = (pgm) => {
  for (const [table, columns] of Object.entries(COLUMNS)) {
    for (const column of columns) {
      pgm.sql(
        `ALTER TABLE public."${table}"
           ALTER COLUMN "${column}" TYPE text
           USING to_char("${column}" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');`,
      );
    }
  }
};

/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.createTable("journal_club_sessions", {
    id: { type: "text", primaryKey: true },
    host_id: { type: "text", notNull: true },
    research_item_id: { type: "text", notNull: true },
    title: { type: "text", notNull: true },
    description: { type: "text", notNull: true },
    scheduled_at: { type: "text", notNull: true },
    duration_minutes: { type: "integer", notNull: true },
    location: { type: "text", notNull: true },
    status: { type: "text", notNull: true },
    created_at: { type: "text", notNull: true },
    updated_at: { type: "text", notNull: true },
    cancelled_at: { type: "text" },
  });

  pgm.createTable("session_rsvps", {
    id: { type: "text", primaryKey: true },
    session_id: { type: "text", notNull: true },
    member_id: { type: "text", notNull: true },
    status: { type: "text", notNull: true },
    created_at: { type: "text", notNull: true },
    updated_at: { type: "text", notNull: true },
  });

  // The list reads the sessions soonest first.
  pgm.createIndex("journal_club_sessions", ["scheduled_at", "id"], {
    name: "journal_club_sessions_scheduled_at_idx",
  });

  // The idempotency guarantee: a member holds at most one RSVP per session, so a repeated RSVP
  // updates one row rather than inserting a second (`journal-club-sessions-slice.md` §5, §9).
  pgm.createIndex("session_rsvps", ["session_id", "member_id"], {
    name: "session_rsvps_session_member_uidx",
    unique: true,
  });

  // The going count and the cancellation recipient list read by session and status.
  pgm.createIndex("session_rsvps", ["session_id", "status"], {
    name: "session_rsvps_session_status_idx",
  });
};

exports.down = (pgm) => {
  pgm.dropIndex("session_rsvps", ["session_id", "status"], {
    ifExists: true,
    name: "session_rsvps_session_status_idx",
  });

  pgm.dropIndex("session_rsvps", ["session_id", "member_id"], {
    ifExists: true,
    name: "session_rsvps_session_member_uidx",
  });

  pgm.dropIndex("journal_club_sessions", ["scheduled_at", "id"], {
    ifExists: true,
    name: "journal_club_sessions_scheduled_at_idx",
  });

  pgm.dropTable("session_rsvps");
  pgm.dropTable("journal_club_sessions");
};

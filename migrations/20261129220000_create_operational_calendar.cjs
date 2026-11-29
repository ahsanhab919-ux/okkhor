/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  // Every calendar entry is durable operational data (`ADR-004`), one row per §3 field
  // (`operational-calendar.md` §3, §10.1). `window_start`/`window_end` are stored as ISO-8601 text
  // (the repo's timestamp convention), and `critical_paths` is a `text[]` so the peak's stressed
  // paths are one value rather than a second table.
  pgm.createTable(
    "operational_calendar_events",
    {
      id: { type: "text", notNull: true },
      name: { type: "text", notNull: true },
      window_start: { type: "text", notNull: true },
      window_end: { type: "text", notNull: true },
      timezone: { type: "text", notNull: true },
      region: { type: "text", notNull: true },
      recurrence: { type: "text", notNull: true },
      recurrence_rule: { type: "text" },
      confidence: { type: "text", notNull: true },
      expected_impact: { type: "text", notNull: true },
      critical_paths: { type: "text[]", notNull: true, default: "{}" },
      expires_at: { type: "text" },
      owner: { type: "text", notNull: true },
      notes: { type: "text" },
    },
    {
      constraints: { primaryKey: ["id"] },
    },
  );

  // The calendar is read in window order — the readiness view orders by `window_start` — so this
  // index serves the primary list read (`operational-calendar.md` §4, §10.1).
  pgm.createIndex("operational_calendar_events", ["window_start"], {
    name: "operational_calendar_events_window_start_idx",
  });

  // A recorded preparation action: one row per human-confirmed §6 action, attributed to its
  // confirmer and never mutating user data (`operational-calendar.md` §6, §10.1).
  pgm.createTable(
    "operational_calendar_actions",
    {
      id: { type: "text", notNull: true },
      event_id: { type: "text", notNull: true },
      kind: { type: "text", notNull: true },
      confirmed_by: { type: "text", notNull: true },
      note: { type: "text" },
      created_at: { type: "text", notNull: true },
    },
    {
      constraints: { primaryKey: ["id"] },
    },
  );

  // Actions are read per event, so this index serves the per-event lookup (`operational-calendar.md`
  // §6, §10.1).
  pgm.createIndex("operational_calendar_actions", ["event_id"], {
    name: "operational_calendar_actions_event_id_idx",
  });
};

exports.down = (pgm) => {
  pgm.dropTable("operational_calendar_actions", { ifExists: true });
  pgm.dropTable("operational_calendar_events", { ifExists: true });
};

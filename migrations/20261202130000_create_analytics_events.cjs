exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.createTable("analytics_events", {
    id: { type: "text", primaryKey: true },
    name: { type: "text", notNull: true },
    user_id: { type: "text" },
    episode_id: { type: "text" },
    session_id: { type: "text", notNull: true },
    properties: { type: "jsonb", notNull: true, default: "{}" },
    occurred_at: { type: "text", notNull: true },
  });

  // The dashboard's per-name rollup reads by name within a window.
  pgm.createIndex("analytics_events", ["name", "occurred_at"], {
    name: "analytics_events_name_occurred_at_idx",
  });

  // Per-episode funnels read by episode within a window.
  pgm.createIndex("analytics_events", ["episode_id", "occurred_at"], {
    name: "analytics_events_episode_id_occurred_at_idx",
  });
};

exports.down = (pgm) => {
  pgm.dropIndex("analytics_events", ["episode_id", "occurred_at"], {
    ifExists: true,
    name: "analytics_events_episode_id_occurred_at_idx",
  });
  pgm.dropIndex("analytics_events", ["name", "occurred_at"], {
    ifExists: true,
    name: "analytics_events_name_occurred_at_idx",
  });

  pgm.dropTable("analytics_events", { ifExists: true });
};

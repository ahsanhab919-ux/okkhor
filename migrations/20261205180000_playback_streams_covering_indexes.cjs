exports.shorthands = undefined;

/**
 * Covers the two foreign keys on `playback_streams` that Supabase's performance advisor flags
 * (device_id → auth_devices, episode_id → episodes). Both parent FKs are `ON DELETE SET NULL`, so
 * Postgres must scan the referencing table on every parent delete unless the child column is
 * indexed. Additive only — no data or column changes.
 */
exports.up = (pgm) => {
  pgm.createIndex("playback_streams", "device_id", {
    name: "playback_streams_device_id_idx",
    ifNotExists: true,
  });

  pgm.createIndex("playback_streams", "episode_id", {
    name: "playback_streams_episode_id_idx",
    ifNotExists: true,
  });
};

exports.down = (pgm) => {
  pgm.dropIndex("playback_streams", [], {
    name: "playback_streams_episode_id_idx",
    ifExists: true,
  });
  pgm.dropIndex("playback_streams", [], {
    name: "playback_streams_device_id_idx",
    ifExists: true,
  });
};

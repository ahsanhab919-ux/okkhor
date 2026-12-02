exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.createTable("media_transcode_jobs", {
    id: { type: "text", primaryKey: true },
    asset_id: { type: "text", notNull: true },
    source_key: { type: "text", notNull: true },
    output_prefix: { type: "text", notNull: true },
    status: { type: "text", notNull: true, default: "queued" },
    attempts: { type: "integer", notNull: true, default: 0 },
    error: { type: "text" },
    created_at: { type: "text", notNull: true },
    updated_at: { type: "text", notNull: true },
    started_at: { type: "text" },
    completed_at: { type: "text" },
  });

  // The claim query reads the least-attempted, oldest queued job first.
  pgm.createIndex("media_transcode_jobs", ["attempts", "created_at", "id"], {
    name: "media_transcode_jobs_claim_idx",
  });

  // One live job per asset: a re-triggered upload reuses the existing job, never double-queues.
  pgm.createIndex("media_transcode_jobs", ["asset_id"], {
    name: "media_transcode_jobs_live_asset_uidx",
    unique: true,
    where: "status IN ('queued', 'running')",
  });
};

exports.down = (pgm) => {
  pgm.dropIndex("media_transcode_jobs", ["asset_id"], {
    ifExists: true,
    name: "media_transcode_jobs_live_asset_uidx",
  });
  pgm.dropIndex("media_transcode_jobs", ["attempts", "created_at", "id"], {
    ifExists: true,
    name: "media_transcode_jobs_claim_idx",
  });
  pgm.dropTable("media_transcode_jobs", { ifExists: true });
};

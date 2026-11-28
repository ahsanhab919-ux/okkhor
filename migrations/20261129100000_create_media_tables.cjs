/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.createTable("media_batches", {
    id: { type: "text", primaryKey: true },
    owner_id: { type: "text", notNull: true },
    label: { type: "text", notNull: true },
    status: { type: "text", notNull: true, default: "draft" },
    created_at: { type: "text", notNull: true },
    updated_at: { type: "text", notNull: true },
    published_at: { type: "text" },
  });

  pgm.createTable("media_assets", {
    id: { type: "text", primaryKey: true },
    batch_id: { type: "text", notNull: true, references: "media_batches", onDelete: "CASCADE" },
    filename: { type: "text", notNull: true },
    content_type: { type: "text", notNull: true },
    // `bigint`: the ingestion ceiling is 2 GiB, which overflows `integer`.
    size_bytes: { type: "bigint", notNull: true },
    object_key: { type: "text", notNull: true },
    kind: { type: "text", notNull: true, default: "other" },
    tags: { type: "jsonb", notNull: true, default: "[]" },
    status: { type: "text", notNull: true, default: "pending" },
    created_at: { type: "text", notNull: true },
    uploaded_at: { type: "text" },
  });

  // The batch list reads newest-created first.
  pgm.createIndex("media_batches", ["created_at", "id"], {
    name: "media_batches_created_at_idx",
  });

  // The workbench reads a batch's assets in upload order.
  pgm.createIndex("media_assets", ["batch_id", "created_at", "id"], {
    name: "media_assets_batch_id_idx",
  });

  // An object key must resolve to exactly one asset, so a re-run cannot double-register a key.
  pgm.createIndex("media_assets", ["object_key"], {
    name: "media_assets_object_key_uidx",
    unique: true,
  });
};

exports.down = (pgm) => {
  pgm.dropIndex("media_assets", ["object_key"], { ifExists: true, name: "media_assets_object_key_uidx" });
  pgm.dropIndex("media_assets", ["batch_id", "created_at", "id"], {
    ifExists: true,
    name: "media_assets_batch_id_idx",
  });
  pgm.dropIndex("media_batches", ["created_at", "id"], { ifExists: true, name: "media_batches_created_at_idx" });
  pgm.dropTable("media_assets", { ifExists: true });
  pgm.dropTable("media_batches", { ifExists: true });
};

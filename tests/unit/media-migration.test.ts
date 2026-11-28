import { createRequire } from "node:module";

const requireFromHere = createRequire(import.meta.url);

type MigrationIndex = {
  name: string;
  unique?: boolean;
  columns: string[];
};

type MigrationPgm = {
  createTable: (table: string, columns: Record<string, unknown>) => void;
  createIndex: (table: string, columns: string[], options?: { name?: string; unique?: boolean }) => void;
  dropIndex: (table: string, columns: string[], options?: { name?: string; ifExists?: boolean }) => void;
  dropTable: (table: string, options?: { ifExists?: boolean }) => void;
};

const migration = requireFromHere("../../migrations/20261129100000_create_media_tables.cjs") as {
  up: (pgm: MigrationPgm) => void;
  down: (pgm: MigrationPgm) => void;
};

describe("media migration", () => {
  it("creates the batch and asset tables with their indexes on up, and drops them on down", () => {
    const events: string[] = [];
    const tables: Record<string, Record<string, unknown>> = {};
    const indexes: MigrationIndex[] = [];
    const pgm: MigrationPgm = {
      createTable: (table, columns) => {
        tables[table] = columns;
        events.push(`createTable:${table}`);
      },
      createIndex: (table, columns, options) => {
        indexes.push({ name: options?.name ?? "", unique: options?.unique, columns });
        events.push(`createIndex:${table}:${options?.name}`);
      },
      dropIndex: (table, _columns, options) => {
        events.push(`dropIndex:${table}:${options?.name}`);
      },
      dropTable: (table) => {
        events.push(`dropTable:${table}`);
      },
    };

    migration.up(pgm);
    migration.down(pgm);

    expect(events).toEqual([
      "createTable:media_batches",
      "createTable:media_assets",
      "createIndex:media_batches:media_batches_created_at_idx",
      "createIndex:media_assets:media_assets_batch_id_idx",
      "createIndex:media_assets:media_assets_object_key_uidx",
      "dropIndex:media_assets:media_assets_object_key_uidx",
      "dropIndex:media_assets:media_assets_batch_id_idx",
      "dropIndex:media_batches:media_batches_created_at_idx",
      "dropTable:media_assets",
      "dropTable:media_batches",
    ]);

    expect(tables.media_batches.id).toMatchObject({ type: "text", primaryKey: true });
    expect(tables.media_batches.owner_id).toMatchObject({ type: "text", notNull: true });
    expect(tables.media_batches.status).toMatchObject({ type: "text", notNull: true, default: "draft" });
    expect(tables.media_batches.published_at).toMatchObject({ type: "text" });

    expect(tables.media_assets.id).toMatchObject({ type: "text", primaryKey: true });
    expect(tables.media_assets.batch_id).toMatchObject({ type: "text", notNull: true });
    expect(tables.media_assets.object_key).toMatchObject({ type: "text", notNull: true });
    // `bigint`: the 2 GiB ingestion ceiling overflows `integer`.
    expect(tables.media_assets.size_bytes).toMatchObject({ type: "bigint", notNull: true });
    expect(tables.media_assets.tags).toMatchObject({ type: "jsonb", notNull: true });
    expect(tables.media_assets.uploaded_at).toMatchObject({ type: "text" });

    // An object key must resolve to exactly one asset, so a re-run cannot double-register a key.
    expect(indexes[2]).toMatchObject({
      name: "media_assets_object_key_uidx",
      unique: true,
      columns: ["object_key"],
    });
  });
});

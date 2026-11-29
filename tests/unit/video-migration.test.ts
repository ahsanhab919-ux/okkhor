import { createRequire } from "node:module";

const requireFromHere = createRequire(import.meta.url);

type ColumnDefinition = { primaryKey?: boolean };

type MigrationPgm = {
  createTable: (
    table: string,
    columns: Record<string, ColumnDefinition>,
    options?: { constraints?: { primaryKey?: string[] } },
  ) => void;
  dropTable: (table: string) => void;
};

const migration = requireFromHere("../../migrations/20261129180000_create_video_productions.cjs") as {
  up: (pgm: MigrationPgm) => void;
  down: (pgm: MigrationPgm) => void;
};

describe("video productions migration", () => {
  it("creates the video-productions table on up and drops it on down", () => {
    const events: string[] = [];
    const pgm: MigrationPgm = {
      createTable: (table, columns, options) => {
        const inlinePrimaryKey = Object.entries(columns)
          .filter(([, definition]) => definition?.primaryKey)
          .map(([name]) => name);
        const primaryKey = options?.constraints?.primaryKey ?? inlinePrimaryKey;

        events.push(`table:${table}:${Object.keys(columns).join(",")}:pk=${primaryKey.join(",")}`);
      },
      dropTable: (table) => {
        events.push(`dropTable:${table}`);
      },
    };

    migration.up(pgm);
    migration.down(pgm);

    expect(events).toEqual([
      "table:video_productions:id,title,language,format,status,created_by,created_at,updated_at:pk=id",
      "dropTable:video_productions",
    ]);
  });
});

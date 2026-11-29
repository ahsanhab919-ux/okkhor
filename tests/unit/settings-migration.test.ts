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

const migration = requireFromHere("../../migrations/20261129120000_create_member_preferences.cjs") as {
  up: (pgm: MigrationPgm) => void;
  down: (pgm: MigrationPgm) => void;
};

describe("member preferences migration", () => {
  it("creates the member-preferences table on up and drops it on down", () => {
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
      "table:member_preferences:user_id,theme,font_scale,email_dispatch,system_push,weekly_roundups,screen_reader_optimized,updated_at:pk=user_id",
      "dropTable:member_preferences",
    ]);
  });
});

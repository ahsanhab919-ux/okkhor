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

const migration = requireFromHere("../../migrations/20261129160000_create_curriculum_units.cjs") as {
  up: (pgm: MigrationPgm) => void;
  down: (pgm: MigrationPgm) => void;
};

describe("curriculum units migration", () => {
  it("creates the curriculum-units table on up and drops it on down", () => {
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
      "table:curriculum_units:id,title,class_level,subject,summary,status,created_by,created_at,updated_at:pk=id",
      "dropTable:curriculum_units",
    ]);
  });
});

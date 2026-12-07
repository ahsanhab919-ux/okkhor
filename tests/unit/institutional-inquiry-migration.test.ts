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
  addConstraint: (table: string, name: string, definition: string) => void;
  sql: (statement: string) => void;
};

const migration = requireFromHere("../../migrations/20261206000000_institutional_inquiries.cjs") as {
  up: (pgm: MigrationPgm) => void;
  down: (pgm: MigrationPgm) => void;
};

describe("institutional inquiries migration", () => {
  it("creates the institutional-inquiries table on up and drops it on down", () => {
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
      addConstraint: (table, name) => {
        events.push(`constraint:${table}:${name}`);
      },
      sql: () => {
        events.push("sql");
      },
    };

    migration.up(pgm);
    migration.down(pgm);

    expect(events).toEqual([
      "table:institutional_inquiries:id,email,created_at:pk=id",
      "constraint:institutional_inquiries:institutional_inquiries_email_check",
      "sql",
      "dropTable:institutional_inquiries",
    ]);
  });
});

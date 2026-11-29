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

const migration = requireFromHere("../../migrations/20261129140000_create_feedback_submissions.cjs") as {
  up: (pgm: MigrationPgm) => void;
  down: (pgm: MigrationPgm) => void;
};

describe("feedback submissions migration", () => {
  it("creates the feedback-submissions table on up and drops it on down", () => {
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
      "table:feedback_submissions:id,author_id,category,message,contact_email,created_at:pk=id",
      "dropTable:feedback_submissions",
    ]);
  });
});

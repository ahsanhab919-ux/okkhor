import { createRequire } from "node:module";

const requireFromHere = createRequire(import.meta.url);

type MigrationPgm = {
  addColumns?: (table: string, columns: Record<string, unknown>) => void;
  dropColumns?: (table: string, columns: string[]) => void;
  func?: (expression: string) => { func: string };
};

const migration = requireFromHere("../../migrations/20261207010000_add_episode_description_tags.cjs") as {
  up: (pgm: MigrationPgm) => void;
  down: (pgm: MigrationPgm) => void;
};

describe("episode description and tags migration", () => {
  it("adds a nullable description and a non-null tags array on up, and reverses both on down", () => {
    const addedColumns: Record<string, Record<string, unknown>> = {};
    const droppedColumns: { table: string; columns: string[] }[] = [];

    const pgm: Required<MigrationPgm> = {
      addColumns: (table, columns) => {
        addedColumns[table] = { ...(addedColumns[table] ?? {}), ...columns };
      },
      dropColumns: (table, columns) => {
        droppedColumns.push({ table, columns });
      },
      func: (expression) => ({ func: expression }),
    };

    migration.up(pgm);
    migration.down(pgm);

    // A single additive, nullable description plus a non-null array defaulting to empty (§16).
    expect(addedColumns.episodes).toMatchObject({
      description: { type: "text" },
      tags: { type: "text[]", notNull: true },
    });

    // The down reverses exactly those two columns.
    expect(droppedColumns).toContainEqual({ table: "episodes", columns: ["description", "tags"] });
  });
});

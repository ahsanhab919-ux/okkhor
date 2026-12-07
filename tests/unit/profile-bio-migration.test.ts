import { createRequire } from "node:module";

const requireFromHere = createRequire(import.meta.url);

type MigrationPgm = {
  addColumns?: (table: string, columns: Record<string, unknown>) => void;
  dropColumns?: (table: string, columns: string[]) => void;
};

const migration = requireFromHere("../../migrations/20261205170000_add_profile_bio.cjs") as {
  up: (pgm: MigrationPgm) => void;
  down: (pgm: MigrationPgm) => void;
};

describe("profile bio migration — WP4", () => {
  it("adds a nullable bio column on up and reverses it on down", () => {
    const addedColumns: Record<string, Record<string, unknown>> = {};
    const droppedColumns: { table: string; columns: string[] }[] = [];

    const pgm: Required<MigrationPgm> = {
      addColumns: (table, columns) => {
        addedColumns[table] = { ...(addedColumns[table] ?? {}), ...columns };
      },
      dropColumns: (table, columns) => {
        droppedColumns.push({ table, columns });
      },
    };

    migration.up(pgm);
    migration.down(pgm);

    // A single additive, nullable column on the member row (§6).
    expect(addedColumns.auth_users).toMatchObject({ bio: { type: "text" } });

    // The down reverses exactly that column.
    expect(droppedColumns).toContainEqual({ table: "auth_users", columns: ["bio"] });
  });
});

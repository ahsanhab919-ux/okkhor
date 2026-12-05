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
  dropTable: (table: string, options?: { ifExists?: boolean }) => void;
  addColumns?: (table: string, columns: Record<string, unknown>) => void;
  dropColumns?: (table: string, columns: string[]) => void;
  dropIndex?: (table: string, columns: string[], options?: { name?: string; ifExists?: boolean }) => void;
  sql?: (sql: string) => void;
};

const migration = requireFromHere("../../migrations/20261128200000_create_notifications.cjs") as {
  up: (pgm: MigrationPgm) => void;
  down: (pgm: MigrationPgm) => void;
};

const accountHubMigration = requireFromHere("../../migrations/20261205160000_account_identity_hub.cjs") as {
  up: (pgm: MigrationPgm) => void;
  down: (pgm: MigrationPgm) => void;
};

describe("notifications migration", () => {
  it("creates the notifications table and its indexes on up, and drops it on down", () => {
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
      dropTable: (table) => {
        events.push(`dropTable:${table}`);
      },
    };

    migration.up(pgm);
    migration.down(pgm);

    expect(events).toEqual([
      "createTable:notifications",
      "createIndex:notifications:notifications_recipient_dedupe_uidx",
      "createIndex:notifications:notifications_recipient_created_at_idx",
      "dropTable:notifications",
    ]);
    expect(tables.notifications.id).toMatchObject({ type: "text", primaryKey: true });
    expect(tables.notifications.recipient_id).toMatchObject({ type: "text", notNull: true });
    expect(tables.notifications.dedupe_key).toMatchObject({ type: "text", notNull: true });
    expect(tables.notifications.read_at).toMatchObject({ type: "text" });
    expect(tables.notifications.created_at).toMatchObject({ type: "text", notNull: true });

    // The idempotency guarantee: one notification per member per item, enforced in the data layer.
    expect(indexes[0]).toMatchObject({
      name: "notifications_recipient_dedupe_uidx",
      unique: true,
      columns: ["recipient_id", "dedupe_key"],
    });
    expect(indexes[1]).toMatchObject({
      name: "notifications_recipient_created_at_idx",
      columns: ["recipient_id", "created_at", "id"],
    });
  });
});

describe("account identity hub migration — WP3 surface", () => {
  it("adds the notification category, its index, and the five notify_* toggles, and reverses them on down", () => {
    const addedColumns: Record<string, Record<string, unknown>> = {};
    const indexes: MigrationIndex[] = [];
    const droppedColumns: { table: string; columns: string[] }[] = [];
    const droppedIndexes: MigrationIndex[] = [];

    const pgm: Required<MigrationPgm> = {
      createTable: () => {},
      createIndex: (table, columns, options) => {
        indexes.push({ name: options?.name ?? "", unique: options?.unique, columns });
      },
      dropTable: () => {},
      addColumns: (table, columns) => {
        addedColumns[table] = { ...(addedColumns[table] ?? {}), ...columns };
      },
      dropColumns: (table, columns) => {
        droppedColumns.push({ table, columns });
      },
      dropIndex: (table, columns, options) => {
        droppedIndexes.push({ name: options?.name ?? "", columns });
      },
      sql: () => {},
    };

    accountHubMigration.up(pgm);
    accountHubMigration.down(pgm);

    // `notifications.category` + the recipient/category/created_at filter index (§5.2, D8).
    expect(addedColumns.notifications).toMatchObject({ category: { type: "text" } });
    expect(indexes).toContainEqual({
      name: "notifications_recipient_category_idx",
      unique: undefined,
      columns: ["recipient_id", "category", "created_at"],
    });

    // The five per-category toggles, each defaulting on (§5.3).
    expect(addedColumns.member_preferences).toMatchObject({
      notify_security: { type: "boolean", notNull: true, default: true },
      notify_membership: { type: "boolean", notNull: true, default: true },
      notify_content: { type: "boolean", notNull: true, default: true },
      notify_community: { type: "boolean", notNull: true, default: true },
      notify_sessions: { type: "boolean", notNull: true, default: true },
    });

    // The down migration reverses the WP3 surface.
    expect(droppedColumns).toContainEqual({ table: "notifications", columns: ["category"] });
    expect(droppedColumns).toContainEqual({
      table: "member_preferences",
      columns: [
        "notify_security",
        "notify_membership",
        "notify_content",
        "notify_community",
        "notify_sessions",
      ],
    });
    expect(droppedIndexes).toContainEqual({
      name: "notifications_recipient_category_idx",
      columns: ["recipient_id", "category", "created_at"],
    });
  });
});

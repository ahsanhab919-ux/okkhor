import { createRequire } from "node:module";

type MigrationPgm = {
  addColumns: (table: string, columns: Record<string, unknown>) => void;
  createIndex: (table: string, column: string | string[], options?: unknown) => void;
  dropIndex: (table: string, column: string | string[], options?: unknown) => void;
  createTable: (table: string, columns: Record<string, unknown>) => void;
  dropTable: (table: string) => void;
  dropColumns: (table: string, columns: string[]) => void;
  sql: (statement: string) => void;
};

const require = createRequire(import.meta.url);
const migration = require("../../migrations/20261205160000_account_identity_hub.cjs") as {
  up: (pgm: MigrationPgm) => void;
  down: (pgm: MigrationPgm) => void;
};

function makePgm() {
  const events: string[] = [];
  const pgm: MigrationPgm = {
    addColumns: (table, columns) =>
      events.push(`addColumns:${table}:${Object.keys(columns).sort().join(",")}`),
    createIndex: (table, column, options) =>
      events.push(`createIndex:${table}:${String(column)}:${(options as { name?: string })?.name ?? ""}`),
    dropIndex: (table, column, options) =>
      events.push(`dropIndex:${table}:${String(column)}:${(options as { name?: string })?.name ?? ""}`),
    createTable: (table) => events.push(`createTable:${table}`),
    dropTable: (table) => events.push(`dropTable:${table}`),
    dropColumns: (table) => events.push(`dropColumns:${table}`),
    sql: (statement) => events.push(`sql:${statement}`),
  };
  return { pgm, events };
}

describe("account identity hub migration", () => {
  it("adds the device metadata columns and backfills first_seen_at", () => {
    const { pgm, events } = makePgm();

    migration.up(pgm);

    expect(events).toContain(
      "addColumns:auth_devices:device_name,device_type,first_seen_at,last_ip,user_agent",
    );
    expect(events.some((event) => event.includes("first_seen_at = created_at"))).toBe(true);
  });

  it("adds the tier/plan, notification category, and preference toggle columns", () => {
    const { pgm, events } = makePgm();

    migration.up(pgm);

    expect(events).toContain("addColumns:memberships:plan_code,tier");
    expect(events).toContain("addColumns:notifications:category");
    expect(events).toContain(
      "addColumns:member_preferences:notify_community,notify_content,notify_membership,notify_security,notify_sessions",
    );
  });

  it("creates playback_streams with the concurrency index and the category index", () => {
    const { pgm, events } = makePgm();

    migration.up(pgm);

    expect(events).toContain("createTable:playback_streams");
    expect(events).toContain(
      "createIndex:playback_streams:user_id,ended_at:playback_streams_user_active_idx",
    );
    expect(events).toContain(
      "createIndex:notifications:recipient_id,category,created_at:notifications_recipient_category_idx",
    );
  });

  it("scopes the playback_streams policy to okkhor_app", () => {
    const { pgm, events } = makePgm();

    migration.up(pgm);

    const policy = events
      .filter((event) => event.startsWith("sql:"))
      .find((event) => event.includes('CREATE POLICY "playback_streams_app_all"'));

    expect(policy).toBeTruthy();
    expect(policy).toContain("TO okkhor_app");
  });

  it("reverses cleanly", () => {
    const { pgm, events } = makePgm();

    migration.down(pgm);

    expect(events).toContain("dropTable:playback_streams");
    expect(events).toContain("dropColumns:member_preferences");
    expect(events).toContain("dropColumns:auth_devices");
    expect(events).toContain("dropColumns:memberships");
  });
});

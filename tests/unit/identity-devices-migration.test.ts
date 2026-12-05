import { createRequire } from "node:module";

type MigrationPgm = {
  addColumns: (table: string, columns: Record<string, unknown>) => void;
  alterColumn: (table: string, column: string, options: unknown) => void;
  createIndex: (table: string, column: string | string[], options?: unknown) => void;
  dropIndex: (table: string, column: string | string[], options?: unknown) => void;
  createTable: (table: string, columns: Record<string, unknown>) => void;
  addConstraint: (table: string, name: string, constraint: unknown) => void;
  dropTable: (table: string) => void;
  dropColumns: (table: string, columns: string[]) => void;
  sql: (statement: string) => void;
};

const require = createRequire(import.meta.url);
const migration = require(
  "../../migrations/20261204130000_identity_devices_and_session_families.cjs",
) as { up: (pgm: MigrationPgm) => void; down: (pgm: MigrationPgm) => void };
const maintenance = require(
  "../../migrations/20261203220000_schedule_pg_cron_maintenance.cjs",
) as { SESSION_ROW_RETENTION_DAYS?: number };

function makePgm() {
  const events: string[] = [];
  const pgm: MigrationPgm = {
    addColumns: (table, columns) =>
      events.push(`addColumns:${table}:${Object.keys(columns).sort().join(",")}`),
    alterColumn: (table, column) => events.push(`alterColumn:${table}:${column}`),
    createIndex: (table, column, options) =>
      events.push(`createIndex:${table}:${String(column)}:${(options as { name?: string })?.name ?? ""}`),
    dropIndex: (table, column, options) =>
      events.push(`dropIndex:${table}:${String(column)}:${(options as { name?: string })?.name ?? ""}`),
    createTable: (table) => events.push(`createTable:${table}`),
    addConstraint: (table, name, constraint) => {
      events.push(`addConstraint:${table}:${name}`);
      const unique = (constraint as { unique?: string[] })?.unique;
      if (unique) {
        events.push(`addConstraintUnique:${table}:(${unique.join(", ")})`);
      }
    },
    dropTable: (table) => events.push(`dropTable:${table}`),
    dropColumns: (table) => events.push(`dropColumns:${table}`),
    sql: (statement) => events.push(`sql:${statement}`),
  };
  return { pgm, events };
}

describe("identity devices & session families migration", () => {
  it("adds the session-family columns and creates auth_devices", () => {
    const { pgm, events } = makePgm();

    migration.up(pgm);

    expect(events).toContain(
      "addColumns:auth_sessions:device_id,family_id,last_seen_at,parent_session_id,revoke_reason,rotated_at",
    );
    expect(events).toContain("createTable:auth_devices");
    expect(events).toContain("createIndex:auth_sessions:family_id:auth_sessions_family_id_idx");
    expect(events).toContain("addConstraint:auth_devices:auth_devices_user_id_device_hash_key");
    expect(events.some((event) => event.includes("(user_id, device_hash)"))).toBe(true);
    expect(events.some((event) => event.includes("family_id = id"))).toBe(true);
  });

  it("reverses cleanly", () => {
    const { pgm, events } = makePgm();

    migration.down(pgm);

    expect(events).toContain("dropTable:auth_devices");
    expect(events).toContain("dropIndex:auth_sessions:family_id:auth_sessions_family_id_idx");
    expect(events).toContain("dropColumns:auth_sessions");
  });

  it("retains rotated and revoked sessions for at least 30 days", () => {
    expect(maintenance.SESSION_ROW_RETENTION_DAYS).toBeGreaterThanOrEqual(30);
  });
});

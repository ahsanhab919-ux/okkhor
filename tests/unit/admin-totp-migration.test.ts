import { createRequire } from "node:module";

type MigrationPgm = {
  createIndex: (table: string, column: string | string[], options?: unknown) => void;
  createTable: (table: string, columns: Record<string, unknown>) => void;
  dropTable: (table: string) => void;
  sql: (statement: string) => void;
};

const require = createRequire(import.meta.url);
const migration = require("../../migrations/20261205200000_admin_totp_and_audit.cjs") as {
  up: (pgm: MigrationPgm) => void;
  down: (pgm: MigrationPgm) => void;
};

function makePgm() {
  const events: string[] = [];
  const pgm: MigrationPgm = {
    createIndex: (table, column, options) =>
      events.push(`createIndex:${table}:${String(column)}:${(options as { name?: string })?.name ?? ""}`),
    createTable: (table) => events.push(`createTable:${table}`),
    dropTable: (table) => events.push(`dropTable:${table}`),
    sql: (statement) => events.push(`sql:${statement}`),
  };
  return { pgm, events };
}

describe("admin TOTP and audit migration — WP-C", () => {
  it("creates the three admin second-factor tables", () => {
    const { pgm, events } = makePgm();

    migration.up(pgm);

    expect(events).toContain("createTable:auth_totp_credentials");
    expect(events).toContain("createTable:auth_recovery_codes");
    expect(events).toContain("createTable:auth_admin_audit");
  });

  it("indexes recovery codes by user and the audit trail newest-first", () => {
    const { pgm, events } = makePgm();

    migration.up(pgm);

    expect(events).toContain(
      "createIndex:auth_recovery_codes:user_id:auth_recovery_codes_user_id_idx",
    );
    expect(events).toContain(
      "createIndex:auth_admin_audit:user_id,created_at:auth_admin_audit_user_created_idx",
    );
  });

  it("scopes every new table's policy to okkhor_app", () => {
    const { pgm, events } = makePgm();

    migration.up(pgm);

    const policies = events
      .filter((event) => event.startsWith("sql:"))
      .filter((event) => event.includes("CREATE POLICY"));

    for (const table of ["auth_totp_credentials", "auth_recovery_codes", "auth_admin_audit"]) {
      const policy = policies.find((event) => event.includes(`"${table}_app_all"`));
      expect(policy).toBeTruthy();
      expect(policy).toContain("TO okkhor_app");
    }
  });

  it("reverses cleanly", () => {
    const { pgm, events } = makePgm();

    migration.down(pgm);

    expect(events).toContain("dropTable:auth_admin_audit");
    expect(events).toContain("dropTable:auth_recovery_codes");
    expect(events).toContain("dropTable:auth_totp_credentials");
  });
});

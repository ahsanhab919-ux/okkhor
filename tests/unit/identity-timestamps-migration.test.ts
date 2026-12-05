import { createRequire } from "node:module";

type MigrationPgm = {
  sql: (statement: string) => void;
};

const require = createRequire(import.meta.url);
const migration = require("../../migrations/20261205120000_normalize_identity_timestamp_columns.cjs") as {
  up: (pgm: MigrationPgm) => void;
  down: (pgm: MigrationPgm) => void;
};

function collect(apply: (pgm: MigrationPgm) => void): string[] {
  const statements: string[] = [];
  apply({ sql: (statement) => statements.push(statement) });
  return statements;
}

describe("identity timestamp normalization migration", () => {
  it("converts every identity *_at text column to timestamptz", () => {
    const statements = collect(migration.up);

    expect(statements).toHaveLength(9);
    for (const statement of statements) {
      expect(statement).toContain("TYPE timestamptz");
      expect(statement).toContain("NULLIF");
    }

    expect(statements.some((s) => s.includes('"auth_users"') && s.includes('"email_verified_at"'))).toBe(true);
    expect(statements.some((s) => s.includes('"auth_users"') && s.includes('"phone_verified_at"'))).toBe(true);
    expect(statements.some((s) => s.includes('"auth_sessions"') && s.includes('"last_seen_at"'))).toBe(true);
    expect(statements.some((s) => s.includes('"auth_sessions"') && s.includes('"rotated_at"'))).toBe(true);
    expect(statements.some((s) => s.includes('"auth_devices"') && s.includes('"created_at"'))).toBe(true);
    expect(statements.some((s) => s.includes('"auth_devices"') && s.includes('"last_seen_at"'))).toBe(true);
    expect(
      statements.some((s) => s.includes('"auth_verification_codes"') && s.includes('"created_at"')),
    ).toBe(true);
    expect(statements.some((s) => s.includes('"auth_verification_codes"') && s.includes('"expires_at"'))).toBe(true);
    expect(statements.some((s) => s.includes('"auth_verification_codes"') && s.includes('"used_at"'))).toBe(true);
  });

  it("reverses back to ISO-8601 text", () => {
    const statements = collect(migration.down);

    expect(statements).toHaveLength(9);
    for (const statement of statements) {
      expect(statement).toContain("TYPE text");
      expect(statement).toContain("to_char");
    }
  });
});

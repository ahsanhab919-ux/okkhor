import { afterAll, describe, expect, it } from "vitest";
import pg from "pg";

const HAS_POSTGRES = Boolean(process.env.DATABASE_URL);

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: 1,
  ssl: process.env.DB_SSL === "require" ? { rejectUnauthorized: false } : undefined,
});

describe.skipIf(!HAS_POSTGRES)("RLS access control", () => {
  afterAll(async () => {
    await pool.end();
  });

  it("okkhor_app role exists with SELECT on auth_users", async () => {
    const role = await pool.query("select 1 from pg_roles where rolname = 'okkhor_app'");
    expect(role.rowCount).toBe(1);

    const { rows } = await pool.query(
      "select has_table_privilege('okkhor_app', 'public.auth_users', 'SELECT') as ok",
    );
    expect(rows[0].ok).toBe(true);
  });

  it("every public business table has RLS enabled", async () => {
    const { rows } = await pool.query(`
      select count(*)::int as n
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r'
        and c.relname <> 'schema_migrations'
        and not c.relrowsecurity`);
    expect(rows[0].n).toBe(0);
  });

  it("denies anon SELECT on auth_users", async () => {
    const { rows } = await pool.query(
      "select has_table_privilege('anon', 'public.auth_users', 'SELECT') as ok",
    );
    expect(rows[0].ok).toBe(false);
  });

  it("grants okkhor_app SELECT on a protected table through a policy", async () => {
    const { rows } = await pool.query(`
      select count(*)::int as n
      from pg_policies
      where schemaname = 'public' and tablename = 'auth_users'
        and 'okkhor_app' = any(roles)`);
    expect(rows[0].n).toBeGreaterThan(0);
  });
});

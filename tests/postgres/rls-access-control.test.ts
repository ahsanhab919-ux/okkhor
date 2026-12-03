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

  it("does not stack an ALL policy with a SELECT policy for okkhor_app", async () => {
    // Mirrors the Supabase `multiple_permissive_policies` advisor rule: a FOR ALL policy already
    // covers SELECT, so pairing it with a FOR SELECT policy creates two permissive policies.
    const { rows } = await pool.query(`
      select tablename
      from pg_policies
      where schemaname = 'public' and 'okkhor_app' = any(roles)
      group by tablename
      having count(*) filter (where cmd = 'ALL') > 0
         and count(*) filter (where cmd = 'SELECT') > 0`);
    expect(rows).toHaveLength(0);
  });

  it("has no remaining text temporal columns", async () => {
    const { rows } = await pool.query(`
      select table_name, column_name
      from information_schema.columns
      where table_schema = 'public' and data_type = 'text'
        and (column_name like '%\\_at'
             or column_name in ('window_start','window_end'))`);
    expect(rows).toHaveLength(0);
  });

  it("indexes every foreign key in public", async () => {
    const { rows } = await pool.query(`
      select con.conrelid::regclass::text as tbl, con.conname
      from pg_constraint con
      join pg_namespace n on n.oid = con.connamespace
      where n.nspname = 'public' and con.contype = 'f'
        and not exists (
          select 1 from pg_index i
          where i.indrelid = con.conrelid
            and (i.indkey::int2[])[0:array_length(con.conkey,1)-1] = con.conkey)`);
    expect(rows).toHaveLength(0);
  });

  it("rejects a zero revenue amount", async () => {
    let rejected = false;
    try {
      await pool.query(
        `insert into public.revenue_entries
           (id, label, source, amount, status, recorded_by, recorded_at, updated_at)
         values ('zero-check', 'x', 'subscription', 0, 'pending', 'test', now(), now())`,
      );
    } catch {
      rejected = true;
    }
    // Best-effort cleanup in case the CHECK constraint is absent.
    await pool.query(`delete from public.revenue_entries where id = 'zero-check'`);
    expect(rejected).toBe(true);
  });
});

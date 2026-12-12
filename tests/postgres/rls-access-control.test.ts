import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getPostgresPoolConfig } from "@/src/modules/platform/infrastructure/postgres-config";

// Skips (does not fail) without a database, mirroring the rest of `tests/postgres`.
const HAS_POSTGRES = Boolean(process.env.DATABASE_URL);

/** The application runtime role (`ADR-011`). Least-privilege and `NOBYPASSRLS`. */
const APP_ROLE = "okkhor_app";

/**
 * Every business table that carries the `okkhor_app` RLS backstop: RLS enabled, a permissive
 * `"<table>_app_all"` policy `TO okkhor_app`, and `SELECT` granted to it. The admin audit/TOTP
 * tables (`auth_admin_audit`, `auth_totp_credentials`, `auth_recovery_codes`) and the playback
 * ledger (`playback_streams`) are included — the RBAC audit found them missing from this guard. The
 * outbox (`outbox_events`) and payout ledger (`payout_requests`) were added by the 2026-12-11
 * full-system validation, which found the same omission.
 * `auth_password_resets` is absent because an earlier identity migration replaced it with
 * `auth_verification_codes`. `maintenance_reports` (owner-only `pg_cron` reporting) is excluded for
 * the same reason the runbook documents: it carries no `okkhor_app` grant, so it needs no policy.
 * (The migration ledger now lives in the Supabase CLI's `supabase_migrations.schema_migrations`,
 * outside `public`, so there is no public ledger table to exclude.)
 */
const BUSINESS_TABLES = [
  "admin_tasks",
  "analytics_events",
  "announcements",
  "auth_admin_audit",
  "auth_devices",
  "auth_recovery_codes",
  "auth_sessions",
  "auth_staff_scope_grants",
  "auth_totp_credentials",
  "auth_users",
  "auth_verification_codes",
  "community_replies",
  "community_reports",
  "community_thread_saves",
  "community_thread_votes",
  "community_threads",
  "content_items",
  "curriculum_units",
  "episode_caption_tracks",
  "episode_publishers_archive",
  "episode_publishing_preferences",
  "episodes",
  "feedback_submissions",
  "institutional_inquiries",
  "journal_club_sessions",
  "media_assets",
  "media_batches",
  "media_transcode_jobs",
  "member_preferences",
  "membership_payments",
  "memberships",
  "notifications",
  "operational_calendar_actions",
  "operational_calendar_events",
  "outbox_events",
  "payout_requests",
  "playback_streams",
  "qoe_rollup_hour",
  "qoe_rollup_minute",
  "qoe_sessions",
  "revenue_entries",
  "saved_items",
  "scholar_verifications",
  "scholar_waitlist",
  "session_rsvps",
  "video_productions",
  "watch_progress",
] as const;

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

/** True only for the local throwaway stack, where minting a test password on `okkhor_app` is safe. */
function isLoopbackDatabase() {
  try {
    return LOOPBACK_HOSTS.has(new URL(process.env.DATABASE_URL ?? "").hostname);
  } catch {
    return false;
  }
}

/**
 * The owner connection. `stg`/`prd` — and, since the local two-role parity fix, local dev too — run
 * the app as the least-privilege `okkhor_app` role, so the owner is supplied separately as
 * `MIGRATION_DATABASE_URL`. CI uses a single owner `DATABASE_URL`, so this falls back to it.
 * The owner is required here because the checks read the catalogs (`pg_roles`, `pg_class`,
 * `pg_policies`, `information_schema`, `has_table_privilege`) and, on loopback, mint a throwaway
 * `okkhor_app` password — neither of which the app role may do.
 */
function getOwnerConnectionString() {
  return process.env.MIGRATION_DATABASE_URL?.trim() || process.env.DATABASE_URL?.trim() || "";
}

/**
 * The RLS backstop the runbook promises (`docs/runbooks/database-roles-and-rls.md`): every business
 * table has RLS enabled and a permissive `okkhor_app` policy, `okkhor_app` is `NOBYPASSRLS` so it is
 * still subject to them, and Supabase's `anon`/`authenticated` hold no grants — so a request that
 * reaches Postgres without going through the app role is denied.
 *
 * The owner connection (see `getOwnerConnectionString`) bypasses RLS, so the first checks read the
 * catalogs. The final check then opens a real session as `okkhor_app` to prove it can read through
 * its policy.
 */
describe.skipIf(!HAS_POSTGRES)("Postgres RLS access control", () => {
  // Built in a hook, not at collection: `describe.skipIf` still runs this factory to register the
  // tests, so a top-level pool would require DATABASE_URL even in the DB-less `test:ci` job.
  let pool: Pool;

  beforeAll(() => {
    pool = new Pool({ ...getPostgresPoolConfig(), connectionString: getOwnerConnectionString() });
  });

  afterAll(async () => {
    await pool.end();
  });

  it("creates okkhor_app as a least-privilege, NOBYPASSRLS login role", async () => {
    const { rows } = await pool.query<{
      rolcanlogin: boolean;
      rolbypassrls: boolean;
      rolsuper: boolean;
    }>(`SELECT rolcanlogin, rolbypassrls, rolsuper FROM pg_roles WHERE rolname = $1`, [APP_ROLE]);

    expect(rows).toHaveLength(1);
    expect(rows[0].rolcanlogin).toBe(true);
    expect(rows[0].rolbypassrls).toBe(false);
    expect(rows[0].rolsuper).toBe(false);
  });

  it("enables Row Level Security on every business table", async () => {
    const { rows } = await pool.query<{ relname: string }>(
      `SELECT c.relname
         FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relkind = 'r'
          AND c.relname = ANY($1::text[])
          AND c.relrowsecurity = false`,
      [BUSINESS_TABLES],
    );

    expect(rows.map((row) => row.relname)).toEqual([]);
  });

  it("gives okkhor_app at least one policy on every business table", async () => {
    const { rows } = await pool.query<{ tablename: string }>(
      `SELECT DISTINCT tablename
         FROM pg_policies
        WHERE schemaname = 'public'
          AND $1::name = ANY(roles)
          AND tablename = ANY($2::text[])`,
      [APP_ROLE, BUSINESS_TABLES],
    );

    const covered = new Set(rows.map((row) => row.tablename));
    const uncovered = BUSINESS_TABLES.filter((table) => !covered.has(table));

    expect(uncovered).toEqual([]);
  });

  it("grants okkhor_app SELECT on every business table", async () => {
    const { rows } = await pool.query<{ table_name: string }>(
      `SELECT table_name
         FROM information_schema.role_table_grants
        WHERE grantee::text = $1
          AND privilege_type = 'SELECT'
          AND table_schema = 'public'
          AND table_name = ANY($2::text[])`,
      [APP_ROLE, BUSINESS_TABLES],
    );

    const granted = new Set(rows.map((row) => row.table_name));
    const missing = BUSINESS_TABLES.filter((table) => !granted.has(table));

    expect(missing).toEqual([]);
  });

  it("grants anon and authenticated no access to the business tables", async () => {
    const { rows } = await pool.query<{ grantee: string; table_name: string }>(
      `SELECT grantee::text AS grantee, table_name
         FROM information_schema.role_table_grants
        WHERE grantee IN ('anon', 'authenticated')
          AND table_schema = 'public'
          AND table_name = ANY($1::text[])`,
      [BUSINESS_TABLES],
    );

    expect(rows).toEqual([]);
  });

  it("removes anon and authenticated from the owner's public default privileges", async () => {
    // Guards 20261204150000: Supabase's default privileges grant ALL on new `public` objects to the
    // API roles, so without this every future migration that adds a table would re-expose it. Scoped
    // to the `postgres` owner — the role migrations create tables as.
    const { rows } = await pool.query<{ owner: string; grantee: string }>(
      `SELECT DISTINCT pg_get_userbyid(d.defaclrole) AS owner, pg_get_userbyid(a.grantee) AS grantee
         FROM pg_default_acl d
         JOIN pg_namespace n ON n.oid = d.defaclnamespace
         CROSS JOIN LATERAL aclexplode(d.defaclacl) a
        WHERE n.nspname = 'public'
          AND pg_get_userbyid(d.defaclrole) = 'postgres'
          AND pg_get_userbyid(a.grantee) IN ('anon', 'authenticated')`,
    );

    expect(rows).toEqual([]);
  });

  it("lets okkhor_app read through its policy but denies anon at the grant layer", async () => {
    // The grant layer denies Supabase's API roles outright, whatever the policies say. Those roles
    // exist only on the Supabase-backed databases; CI runs a plain Postgres service, so the `anon`
    // assertion is exercised only where the role is actually present.
    const { rows: anonRole } = await pool.query<{ exists: boolean }>(
      `SELECT to_regrole('anon') IS NOT NULL AS exists`,
    );
    if (anonRole[0].exists) {
      const { rows: anonPrivilege } = await pool.query<{ allowed: boolean }>(
        `SELECT has_table_privilege('anon'::name, 'public.content_items', 'SELECT') AS allowed`,
      );
      expect(anonPrivilege[0].allowed).toBe(false);
    }

    const { rows: appPrivilege } = await pool.query<{ allowed: boolean }>(
      `SELECT has_table_privilege($1::name, 'public.content_items', 'SELECT') AS allowed`,
      [APP_ROLE],
    );
    expect(appPrivilege[0].allowed).toBe(true);

    if (!isLoopbackDatabase()) {
      // Never mutate roles on a shared database. The catalog assertions above still prove the grant
      // layer; the live session is exercised only against the local throwaway stack.
      return;
    }

    // Prove a real `okkhor_app` session can read through its `NOBYPASSRLS` policy. When the runtime
    // `DATABASE_URL` already authenticates as `okkhor_app` (local dev, after `npm run db:role:local`)
    // use it directly; otherwise — CI's single owner URL — mint a throwaway password for the session
    // and clear it afterwards.
    const runtimeIsAppRole = (() => {
      try {
        return new URL(process.env.DATABASE_URL ?? "").username === APP_ROLE;
      } catch {
        return false;
      }
    })();

    let appPool: Pool;
    let mintedPassword = false;

    if (runtimeIsAppRole) {
      appPool = new Pool({ ...getPostgresPoolConfig(), max: 1 });
    } else {
      const password = `rls-test-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const { rows: minted } = await pool.query<{ statement: string }>(
        `SELECT format('ALTER ROLE %I WITH PASSWORD %L', $1::text, $2::text) AS statement`,
        [APP_ROLE, password],
      );
      await pool.query(minted[0].statement);
      mintedPassword = true;

      const appUrl = new URL(getOwnerConnectionString());
      appUrl.username = APP_ROLE;
      appUrl.password = password;
      appPool = new Pool({ connectionString: appUrl.toString(), max: 1 });
    }

    try {
      const { rows } = await appPool.query<{ count: number }>(
        "SELECT count(*)::int AS count FROM content_items",
      );
      // RLS is on and okkhor_app is NOBYPASSRLS, so this succeeds only through its policy.
      expect(rows[0].count).toBeGreaterThanOrEqual(0);
    } finally {
      await appPool.end();
      if (mintedPassword) {
        await pool.query(`ALTER ROLE ${APP_ROLE} WITH PASSWORD NULL`);
      }
    }
  });
});

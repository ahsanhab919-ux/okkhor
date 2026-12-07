#!/usr/bin/env node
/**
 * Gives the local Supabase CLI stack's `okkhor_app` role a known password so the runtime
 * `DATABASE_URL` can authenticate as the least-privilege, `NOBYPASSRLS` role instead of the owner.
 * BEFORE this, local dev connected as `postgres` (which `BYPASSRLS`es), so the RLS policies that
 * police every query in `stg`/`prd` never ran on a developer machine (`ADR-011`).
 *
 * Local-only and idempotent. Refuses to run against a non-loopback host, so it can never touch a
 * shared/QA/Prod database. Run once after `npm run db:migrate` (which creates the role):
 *
 *   npm run db:role:local
 *
 * The password comes from `LOCAL_APP_DB_PASSWORD` and defaults to the throwaway `okkhor_app`
 * convention (the local stack is a disposable loopback cluster). It is never committed: `.env.local`
 * is git-ignored, and CI/QA/Prod set the real password out-of-band (see
 * `docs/runbooks/database-roles-and-rls.md`).
 */
import { Pool } from "pg";

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
const APP_ROLE = "okkhor_app";
const DEFAULT_PASSWORD = "okkhor_app";

const ownerUrl = process.env.MIGRATION_DATABASE_URL?.trim() || process.env.DATABASE_URL?.trim();

if (!ownerUrl) {
  console.error(
    "MIGRATION_DATABASE_URL (or DATABASE_URL) is required — run via `npm run db:role:local`, which loads .env.local.",
  );
  process.exit(1);
}

let host;
try {
  host = new URL(ownerUrl).hostname;
} catch {
  console.error("The owner connection string is not a valid URL.");
  process.exit(1);
}

if (!LOOPBACK_HOSTS.has(host)) {
  console.error(
    `Refusing to alter ${APP_ROLE} on non-loopback host "${host}" — this script is local-only.`,
  );
  process.exit(1);
}

const password = process.env.LOCAL_APP_DB_PASSWORD?.trim() || DEFAULT_PASSWORD;
const pool = new Pool({ connectionString: ownerUrl, max: 1 });

try {
  const { rows } = await pool.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [APP_ROLE]);

  if (rows.length === 0) {
    console.error(`Role ${APP_ROLE} does not exist. Run "npm run db:migrate" first.`);
    process.exit(1);
  }

  // `ALTER ROLE` is a utility statement, so the password must be inlined via format() rather than
  // bound as a parameter (mirrors the throwaway mint in tests/postgres/rls-access-control.test.ts).
  const { rows: [statement] } = await pool.query(
    `SELECT format('ALTER ROLE %I WITH LOGIN NOBYPASSRLS PASSWORD %L', $1::text, $2::text) AS sql`,
    [APP_ROLE, password],
  );
  await pool.query(statement.sql);

  const runtimeUrl = new URL(ownerUrl);
  runtimeUrl.username = APP_ROLE;
  runtimeUrl.password = password;

  console.log(
    `Local ${APP_ROLE} role is ready (password: ${
      process.env.LOCAL_APP_DB_PASSWORD ? "LOCAL_APP_DB_PASSWORD" : "default local convention"
    }).`,
  );
  console.log("Set these in .env.local so local dev exercises RLS like QA/Prod:");
  console.log(`  DATABASE_URL=${runtimeUrl.toString()}`);
  console.log(`  MIGRATION_DATABASE_URL=${ownerUrl}`);
} finally {
  await pool.end();
}

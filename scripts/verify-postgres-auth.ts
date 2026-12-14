import { randomUUID } from "node:crypto";

import { Pool } from "pg";

import { getPostgresPoolConfig } from "../src/modules/platform/infrastructure/postgres-config";

type TablePrivilegeResult = {
  table_name: string;
  can_select: boolean;
  can_insert: boolean;
  can_update: boolean;
  can_delete: boolean;
};

async function verifyConnectivity(pool: Pool) {
  const result = await pool.query<{
    current_database: string;
    current_user: string;
    server_address: string | null;
    server_port: number | null;
    backend_pid: number;
  }>(`
    SELECT
      current_database() AS current_database,
      current_user AS current_user,
      inet_server_addr()::text AS server_address,
      inet_server_port() AS server_port,
      pg_backend_pid() AS backend_pid
  `);

  return result.rows[0];
}

/**
 * Every `public` table the application role is expected to read *and* write. Kept exhaustive so the
 * verifier cannot silently lag behind a new migration (audit F-3): adding a table without granting
 * the role privileges is caught here rather than in production. Tables with narrower privileges live
 * in the restricted tiers below, not in this list.
 */
const EXPECTED_TABLES = [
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
  "membership_webhook_events",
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

/**
 * Append-only ledgers: the application role may `INSERT`/`SELECT` but never `UPDATE`/`DELETE`
 * (the migration explicitly revokes those). The verifier asserts the absence of update/delete, not
 * merely the presence of the two it needs.
 */
const APPEND_ONLY_TABLES = ["content_audit_events"] as const;

/**
 * Read-only tables the application inspects but never writes — the retired-permission archive. Only
 * `SELECT` is granted; insert/update/delete must be absent.
 */
const READ_ONLY_TABLES = ["episode_publishers_archive"] as const;

/**
 * Internal operations tables owned by the migration role. The application role must hold no
 * privilege on them at all.
 */
const NO_ACCESS_TABLES = ["maintenance_reports"] as const;

/**
 * The four privilege tiers must partition cleanly: a table belongs to exactly one. A typo that put a
 * table in both the default (full-CRUD) set and a restricted tier would otherwise be silently
 * resolved by whichever branch runs first, so this is asserted at module load (audit F-3).
 */
const RESTRICTED_TABLES = new Set<string>([
  ...APPEND_ONLY_TABLES,
  ...READ_ONLY_TABLES,
  ...NO_ACCESS_TABLES,
]);
const TIER_OVERLAP = EXPECTED_TABLES.filter((tableName) => RESTRICTED_TABLES.has(tableName));

if (TIER_OVERLAP.length > 0) {
  throw new Error(
    `Verifier misconfigured: ${TIER_OVERLAP.join(", ")} appear in both the full-CRUD set and a restricted tier.`,
  );
}

const ALL_VERIFIED_TABLES = [...EXPECTED_TABLES, ...APPEND_ONLY_TABLES, ...READ_ONLY_TABLES, ...NO_ACCESS_TABLES];

type PrivilegeExpectation = {
  select: boolean;
  insert: boolean;
  update: boolean;
  delete: boolean;
};

/**
 * Expected privileges for one table, keyed by tier. Anything not in a restricted tier is expected to
 * be fully writable by the application role.
 */
function expectedPrivilegesFor(tableName: string): PrivilegeExpectation {
  if ((NO_ACCESS_TABLES as readonly string[]).includes(tableName)) {
    return { select: false, insert: false, update: false, delete: false };
  }

  if ((APPEND_ONLY_TABLES as readonly string[]).includes(tableName)) {
    return { select: true, insert: true, update: false, delete: false };
  }

  if ((READ_ONLY_TABLES as readonly string[]).includes(tableName)) {
    return { select: true, insert: false, update: false, delete: false };
  }

  return { select: true, insert: true, update: true, delete: true };
}

async function verifySchemaPresence(pool: Pool) {
  // `pg_tables` (not `information_schema.tables`) because the latter hides tables the current role
  // holds no privilege on — exactly the `NO_ACCESS_TABLES` we must confirm exist.
  const result = await pool.query<{ table_name: string }>(
    `
      SELECT tablename AS table_name
      FROM pg_tables
      WHERE schemaname = 'public'
        AND tablename = ANY($1::text[])
      ORDER BY tablename ASC
    `,
    [ALL_VERIFIED_TABLES],
  );

  const discoveredTables = new Set(result.rows.map((row) => row.table_name));
  const missing = ALL_VERIFIED_TABLES.filter((tableName) => !discoveredTables.has(tableName));

  if (missing.length > 0) {
    throw new Error(
      `Required tables not found (${missing.join(", ")}). Run "npm run db:migrate" before verification.`,
    );
  }

  return [...ALL_VERIFIED_TABLES].sort();
}

async function verifyPrivileges(pool: Pool) {
  const result = await pool.query<TablePrivilegeResult>(
    `
      SELECT
        table_name,
        has_table_privilege(current_user, format('public.%I', table_name), 'SELECT') AS can_select,
        has_table_privilege(current_user, format('public.%I', table_name), 'INSERT') AS can_insert,
        has_table_privilege(current_user, format('public.%I', table_name), 'UPDATE') AS can_update,
        has_table_privilege(current_user, format('public.%I', table_name), 'DELETE') AS can_delete
      FROM unnest($1::text[]) AS required_tables(table_name)
    `,
    [ALL_VERIFIED_TABLES],
  );

  const violations: string[] = [];

  for (const row of result.rows) {
    const expected = expectedPrivilegesFor(row.table_name);
    const mismatches: string[] = [];

    if (row.can_select !== expected.select) {
      mismatches.push(`SELECT should be ${expected.select}`);
    }
    if (row.can_insert !== expected.insert) {
      mismatches.push(`INSERT should be ${expected.insert}`);
    }
    if (row.can_update !== expected.update) {
      mismatches.push(`UPDATE should be ${expected.update}`);
    }
    if (row.can_delete !== expected.delete) {
      mismatches.push(`DELETE should be ${expected.delete}`);
    }

    if (mismatches.length > 0) {
      violations.push(`${row.table_name} (${mismatches.join(", ")})`);
    }
  }

  if (violations.length > 0) {
    throw new Error(`Privilege mismatches detected for: ${violations.join("; ")}`);
  }

  return result.rows;
}

async function verifyConnectionReuse(pool: Pool) {
  const firstClient = await pool.connect();
  const firstPidResult = await firstClient.query<{ backend_pid: number }>("SELECT pg_backend_pid() AS backend_pid");
  const firstPid = firstPidResult.rows[0]?.backend_pid;
  firstClient.release();

  const totalAfterFirstRelease = pool.totalCount;

  const secondClient = await pool.connect();
  const secondPidResult = await secondClient.query<{ backend_pid: number }>("SELECT pg_backend_pid() AS backend_pid");
  const secondPid = secondPidResult.rows[0]?.backend_pid;
  secondClient.release();

  return {
    firstPid,
    secondPid,
    poolTotalCount: pool.totalCount,
    reused: firstPid === secondPid && totalAfterFirstRelease >= 1,
  };
}

async function verifyCrudAndTransactions(pool: Pool) {
  const verificationId = `verify-${randomUUID()}`;
  const email = `verify-${randomUUID()}@example.com`;
  const phoneNumber = `+88019${Date.now().toString().slice(-8)}`;
  const sessionId = `session-${randomUUID()}`;
  const codeId = `code-${randomUUID()}`;
  const now = new Date().toISOString();
  const later = new Date(Date.now() + 15 * 60 * 1000).toISOString();

  try {
    await pool.query(
      `
        INSERT INTO auth_users (
          id, email, email_verified_at, phone_number, display_name, locale, roles,
          created_at, updated_at, password_updated_at, password_hash
        ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11)
      `,
      [verificationId, email, now, phoneNumber, "Verification User", "en-BD", JSON.stringify(["learner"]), now, now, now, "hash"],
    );

    const insertedUser = await pool.query<{ id: string; email: string }>(
      "SELECT id, email FROM auth_users WHERE id = $1",
      [verificationId],
    );

    if (insertedUser.rowCount !== 1) {
      throw new Error("Auth user insert/read verification failed.");
    }

    await pool.query(
      `
        INSERT INTO auth_sessions (
          id, user_id, family_id, refresh_token_hash, created_at, last_seen_at, expires_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)
      `,
      [sessionId, verificationId, sessionId, "refresh-hash", now, now, later],
    );

    await pool.query(
      `
        INSERT INTO auth_verification_codes (
          id, user_id, purpose, destination, code_hash, created_at, expires_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)
      `,
      [codeId, verificationId, "password_reset", email, "code-hash", now, later],
    );

    const client = await pool.connect();

    try {
      await client.query("BEGIN");
      await client.query("UPDATE auth_users SET display_name = $2, updated_at = $3 WHERE id = $1", [
        verificationId,
        "Verification User Updated",
        later,
      ]);

      const insideTransaction = await client.query<{ display_name: string }>(
        "SELECT display_name FROM auth_users WHERE id = $1",
        [verificationId],
      );

      if (insideTransaction.rows[0]?.display_name !== "Verification User Updated") {
        throw new Error("Transactional update visibility check failed.");
      }

      await client.query("ROLLBACK");
    } finally {
      client.release();
    }

    const afterRollback = await pool.query<{ display_name: string }>("SELECT display_name FROM auth_users WHERE id = $1", [
      verificationId,
    ]);

    if (afterRollback.rows[0]?.display_name !== "Verification User") {
      throw new Error("Transaction rollback verification failed.");
    }
  } finally {
    await pool.query("DELETE FROM auth_verification_codes WHERE id = $1", [codeId]);
    await pool.query("DELETE FROM auth_sessions WHERE id = $1", [sessionId]);
    await pool.query("DELETE FROM auth_users WHERE id = $1", [verificationId]);
  }
}

async function main() {
  const pool = new Pool(getPostgresPoolConfig());

  try {
    const connectivity = await verifyConnectivity(pool);
    const tables = await verifySchemaPresence(pool);
    const privileges = await verifyPrivileges(pool);
    const reuse = await verifyConnectionReuse(pool);
    await verifyCrudAndTransactions(pool);

    console.log("PostgreSQL full-link verification passed.");
    console.log(
      JSON.stringify(
        {
          connectivity,
          tables,
          privileges,
          reuse,
          pool: {
            max: pool.options.max,
            idleTimeoutMillis: pool.options.idleTimeoutMillis,
            connectionTimeoutMillis: pool.options.connectionTimeoutMillis,
            maxUses: pool.options.maxUses,
          },
        },
        null,
        2,
      ),
    );
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error("PostgreSQL full-link verification failed.");
  console.error(error);
  process.exitCode = 1;
});

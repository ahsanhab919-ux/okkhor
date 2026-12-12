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

const EXPECTED_TABLES = [
  "auth_users",
  "auth_sessions",
  "auth_verification_codes",
  "content_items",
  "content_audit_events",
  "scholar_verifications",
  "community_threads",
  "community_replies",
  "community_reports",
  "community_thread_votes",
  "community_thread_saves",
  "saved_items",
  "notifications",
  "journal_club_sessions",
  "session_rsvps",
  "media_batches",
  "media_assets",
  "member_preferences",
  "feedback_submissions",
  "institutional_inquiries",
  "curriculum_units",
  "revenue_entries",
  "video_productions",
  "announcements",
  "operational_calendar_events",
  "operational_calendar_actions",
  "admin_tasks",
  "episodes",
  "episode_caption_tracks",
  "episode_publishing_preferences",
  "memberships",
  "membership_payments",
  "watch_progress",
  "scholar_waitlist",
  "outbox_events",
] as const;

/**
 * Append-only ledgers: the application role may `INSERT`/`SELECT` but never `UPDATE`/`DELETE`
 * (the migration explicitly revokes those). Presence is required, full CRUD is not.
 */
const APPEND_ONLY_TABLES = ["content_audit_events"] as const;

async function verifySchemaPresence(pool: Pool) {
  const result = await pool.query<{ table_name: string }>(
    `
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name = ANY($1::text[])
      ORDER BY table_name ASC
    `,
    [[...EXPECTED_TABLES]],
  );

  const discoveredTables = new Set(result.rows.map((row) => row.table_name));
  const missing = EXPECTED_TABLES.filter((tableName) => !discoveredTables.has(tableName));

  if (missing.length > 0) {
    throw new Error(
      `Required tables not found (${missing.join(", ")}). Run "npm run db:migrate" before verification.`,
    );
  }

  return [...EXPECTED_TABLES].sort();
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
    [[...EXPECTED_TABLES]],
  );

  const insufficient = result.rows.filter((row) => {
    if (!row.can_select || !row.can_insert) {
      return true;
    }

    return !APPEND_ONLY_TABLES.includes(row.table_name as (typeof APPEND_ONLY_TABLES)[number])
      ? !row.can_update || !row.can_delete
      : false;
  });

  if (insufficient.length > 0) {
    throw new Error(`Insufficient table privileges detected for: ${insufficient.map((row) => row.table_name).join(", ")}`);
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

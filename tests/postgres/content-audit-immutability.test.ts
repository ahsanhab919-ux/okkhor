import { randomUUID } from "node:crypto";

import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  closeSharedPostgresPool,
  getPostgresPoolConfig,
  getSharedPostgresPool,
} from "@/src/modules/platform/infrastructure/postgres-config";

const HAS_POSTGRES = Boolean(process.env.DATABASE_URL);

/**
 * The owner connection (`MIGRATION_DATABASE_URL`, falling back to `DATABASE_URL` where a single owner
 * role serves both). The append-only guard has two layers: `20261211141000_content_takedown_and_audit.sql`
 * denies `okkhor_app` UPDATE/DELETE/TRUNCATE outright, so only the owner ever reaches the trigger —
 * and what this suite guards is that the ledger is immutable even then. Reading the ledger back
 * through the runtime pool would only ever prove the grant, not the trigger.
 */
function getOwnerConnectionString() {
  return process.env.MIGRATION_DATABASE_URL?.trim() || process.env.DATABASE_URL?.trim() || "";
}

describe.skipIf(!HAS_POSTGRES)("content audit ledger immutability", () => {
  const id = `audit-immutable-${randomUUID()}`;
  // Built in a hook, not at collection: `describe.skipIf` still runs this factory to register the
  // tests, so a top-level pool would require DATABASE_URL even in the DB-less `test:ci` job.
  let ownerPool: Pool;

  beforeAll(() => {
    ownerPool = new Pool({
      ...getPostgresPoolConfig(),
      connectionString: getOwnerConnectionString(),
    });
  });

  afterAll(async () => {
    if (!HAS_POSTGRES) {
      return;
    }
    await ownerPool.end();
    await closeSharedPostgresPool();
  });

  it("rejects UPDATE, DELETE, and TRUNCATE for the table owner", async () => {
    const pool = ownerPool;

    const { rows: triggers } = await pool.query<{ definition: string }>(
      `SELECT pg_get_triggerdef(t.oid) AS definition
         FROM pg_trigger t
         JOIN pg_class c ON c.oid = t.tgrelid
         JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relname = 'content_audit_events'
          AND NOT t.tgisinternal`,
    );
    const definition = triggers.map((row) => row.definition).join("\n");
    expect(definition).toMatch(/UPDATE/i);
    expect(definition).toMatch(/DELETE/i);
    expect(definition).toMatch(/TRUNCATE/i);

    await pool.query(
      `INSERT INTO content_audit_events (id, entity_type, entity_id, action, details, created_at)
       VALUES ($1, 'episode', 'episode-immutable', 'episode.published', '{}'::jsonb, now())`,
      [id],
    );

    await expect(
      pool.query(`UPDATE content_audit_events SET reason = 'rewritten' WHERE id = $1`, [id]),
    ).rejects.toThrow(/append-only/i);
    await expect(pool.query(`DELETE FROM content_audit_events WHERE id = $1`, [id])).rejects.toThrow(
      /append-only/i,
    );
    await expect(pool.query(`TRUNCATE content_audit_events`)).rejects.toThrow(/append-only/i);

    const { rows } = await pool.query(`SELECT reason FROM content_audit_events WHERE id = $1`, [id]);
    expect(rows).toHaveLength(1);
    expect(rows[0].reason).toBeNull();

    await expect(
      pool.query(`UPDATE content_audit_events SET actor_id = NULL WHERE id = $1`, [id]),
    ).rejects.toThrow(/append-only/i);
  });

  it("lets auth user deletion clear actor_id and keeps the ledger row", async () => {
    const pool = getSharedPostgresPool();
    const userId = `audit-actor-${randomUUID()}`;
    const eventId = `audit-actor-event-${randomUUID()}`;
    const now = new Date().toISOString();

    await pool.query(
      `INSERT INTO auth_users (
         id, email, display_name, locale, roles, created_at, updated_at, password_updated_at, password_hash
       ) VALUES ($1, $2, 'Audit Actor', 'en-BD', '["learner"]'::jsonb, $3, $3, $3, 'hash')`,
      [userId, `${userId}@pg.example.com`, now],
    );
    await pool.query(
      `INSERT INTO content_audit_events (id, entity_type, entity_id, action, actor_id, reason, details, created_at)
       VALUES ($1, 'episode', 'episode-actor', 'episode.published', $2, 'kept', '{}'::jsonb, now())`,
      [eventId, userId],
    );

    await pool.query(`DELETE FROM auth_users WHERE id = $1`, [userId]);

    const { rows } = await pool.query<{ actor_id: string | null; reason: string | null }>(
      `SELECT actor_id, reason FROM content_audit_events WHERE id = $1`,
      [eventId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].actor_id).toBeNull();
    expect(rows[0].reason).toBe("kept");
  });
});

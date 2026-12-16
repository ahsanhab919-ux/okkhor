import { randomUUID } from "node:crypto";

import { afterAll, describe, expect, it } from "vitest";

import { closeSharedPostgresPool, getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

const HAS_POSTGRES = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_POSTGRES)("content audit ledger immutability", () => {
  const id = `audit-immutable-${randomUUID()}`;

  afterAll(async () => {
    if (!HAS_POSTGRES) {
      return;
    }
    await closeSharedPostgresPool();
  });

  it("rejects UPDATE, DELETE, and TRUNCATE against the ledger", async () => {
    const pool = getSharedPostgresPool();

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

    // Two layers deny a rewrite. `20261211141000_content_takedown_and_audit.sql` revokes
    // UPDATE/DELETE/TRUNCATE from `okkhor_app`, so a least-privilege connection — which the local
    // stack uses for `DATABASE_URL` — fails the privilege check. A role that does hold the grant, the
    // table owner or `service_role`, instead trips the append-only trigger installed by
    // `20261212120000_content_audit_append_only.sql`. CI's `DATABASE_URL` is the owning `okkhor_ci`
    // role, so the two layers trade places by environment; assert that the write is rejected without
    // pinning which layer produced it. The trigger-definition checks above prove the second layer is
    // installed regardless of which one fires here.
    const rejection = /append-only|permission denied/i;

    await expect(
      pool.query(`UPDATE content_audit_events SET reason = 'rewritten' WHERE id = $1`, [id]),
    ).rejects.toThrow(rejection);
    await expect(pool.query(`DELETE FROM content_audit_events WHERE id = $1`, [id])).rejects.toThrow(
      rejection,
    );
    await expect(pool.query(`TRUNCATE content_audit_events`)).rejects.toThrow(rejection);

    const { rows } = await pool.query(`SELECT reason FROM content_audit_events WHERE id = $1`, [id]);
    expect(rows).toHaveLength(1);
    expect(rows[0].reason).toBeNull();

    await expect(
      pool.query(`UPDATE content_audit_events SET actor_id = NULL WHERE id = $1`, [id]),
    ).rejects.toThrow(rejection);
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

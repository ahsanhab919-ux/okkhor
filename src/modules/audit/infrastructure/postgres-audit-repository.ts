import type { Pool, PoolClient } from "pg";

import type {
  ContentAuditAction,
  ContentAuditEntityType,
  ContentAuditRecord,
  ContentAuditRepository,
} from "@/src/modules/audit/domain/audit-types";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

type PostgresContentAuditRow = {
  id: string;
  entity_type: ContentAuditEntityType;
  entity_id: string;
  action: ContentAuditAction;
  actor_id: string | null;
  reason: string | null;
  details: Record<string, unknown>;
  created_at: Date | string;
};

const AUDIT_COLUMNS = "id, entity_type, entity_id, action, actor_id, reason, details, created_at";

declare global {
  var __okkhorPostgresContentAuditRepository: ContentAuditRepository | undefined;
}

/** Renders a `timestamptz` (a `Date` from `pg`) or a stored string as an ISO-8601 instant. */
function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

function mapAuditRow(row: PostgresContentAuditRow): ContentAuditRecord {
  return {
    id: row.id,
    entityType: row.entity_type,
    entityId: row.entity_id,
    action: row.action,
    actorId: row.actor_id ?? undefined,
    reason: row.reason ?? undefined,
    details: row.details ?? {},
    createdAt: toIso(row.created_at),
  };
}

type Queryable = Pick<Pool | PoolClient, "query">;

/** Inserts one ledger row on the caller's connection so it can join that connection's transaction. */
export async function insertContentAuditEvent(
  db: Queryable,
  record: ContentAuditRecord,
): Promise<void> {
  await db.query(
    `
      INSERT INTO content_audit_events (id, entity_type, entity_id, action, actor_id, reason, details, created_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    `,
    [
      record.id,
      record.entityType,
      record.entityId,
      record.action,
      record.actorId ?? null,
      record.reason ?? null,
      JSON.stringify(record.details),
      record.createdAt,
    ],
  );
}

function createPostgresContentAuditRepository(pool: Pool): ContentAuditRepository {
  return {
    async append(record) {
      await insertContentAuditEvent(pool, record);
    },
    async listByEntity(entityType, entityId, limit) {
      const result = await pool.query<PostgresContentAuditRow>(
        `
          SELECT ${AUDIT_COLUMNS}
          FROM content_audit_events
          WHERE entity_type = $1 AND entity_id = $2
          ORDER BY created_at DESC, id DESC
          LIMIT $3
        `,
        [entityType, entityId, limit],
      );

      return result.rows.map(mapAuditRow);
    },
    async listRecent(limit) {
      const result = await pool.query<PostgresContentAuditRow>(
        `
          SELECT ${AUDIT_COLUMNS}
          FROM content_audit_events
          ORDER BY created_at DESC, id DESC
          LIMIT $1
        `,
        [limit],
      );

      return result.rows.map(mapAuditRow);
    },
  };
}

export function getPostgresContentAuditRepository(): ContentAuditRepository {
  if (!globalThis.__okkhorPostgresContentAuditRepository) {
    globalThis.__okkhorPostgresContentAuditRepository = createPostgresContentAuditRepository(
      getSharedPostgresPool(),
    );
  }

  return globalThis.__okkhorPostgresContentAuditRepository;
}

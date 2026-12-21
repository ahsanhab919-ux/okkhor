import type { Pool } from "pg";

import type {
  NotificationSuppression,
  NotificationSuppressionReason,
  NotificationSuppressionRepository,
  NotificationSuppressionSource,
  SuppressibleChannel,
} from "@/src/modules/notifications/domain/notification-suppression";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

type SuppressionRow = {
  id: string;
  channel: SuppressibleChannel;
  address: string;
  reason: NotificationSuppressionReason;
  source: NotificationSuppressionSource;
  created_at: Date | string;
};

declare global {
  var __okkhorPostgresNotificationSuppressionRepository: NotificationSuppressionRepository | undefined;
}

function toIsoRequired(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

function mapSuppressionRow(row: SuppressionRow): NotificationSuppression {
  return {
    id: row.id,
    channel: row.channel,
    address: row.address,
    reason: row.reason,
    source: row.source,
    createdAt: toIsoRequired(row.created_at),
  };
}

const SUPPRESSION_COLUMNS = "id, channel, address, reason, source, created_at";

function getPool(): Pool {
  return getSharedPostgresPool();
}

function createPostgresNotificationSuppressionRepository(pool: Pool): NotificationSuppressionRepository {
  async function selectByAddress(
    channel: SuppressibleChannel,
    address: string,
  ): Promise<NotificationSuppression | undefined> {
    const result = await pool.query<SuppressionRow>(
      `SELECT ${SUPPRESSION_COLUMNS} FROM notification_suppressions WHERE channel = $1 AND address = $2 LIMIT 1`,
      [channel, address],
    );

    return result.rows[0] ? mapSuppressionRow(result.rows[0]) : undefined;
  }

  return {
    async addSuppression(suppression) {
      // Idempotent on `(channel, address)`: a retried webhook neither duplicates the row nor
      // reorders the list — the existing row keeps its `id`/`created_at`, and only the reason and
      // source are refreshed to the newest report.
      const updated = await pool.query<SuppressionRow>(
        `
          INSERT INTO notification_suppressions (id, channel, address, reason, source, created_at)
          VALUES ($1, $2, $3, $4, $5, $6)
          ON CONFLICT (channel, address)
          DO UPDATE SET reason = EXCLUDED.reason, source = EXCLUDED.source
          RETURNING ${SUPPRESSION_COLUMNS}
        `,
        [
          suppression.id,
          suppression.channel,
          suppression.address,
          suppression.reason,
          suppression.source,
          suppression.createdAt,
        ],
      );

      return mapSuppressionRow(updated.rows[0]);
    },
    async isSuppressed(channel, address) {
      const result = await pool.query(
        "SELECT 1 FROM notification_suppressions WHERE channel = $1 AND address = $2 LIMIT 1",
        [channel, address],
      );

      return result.rows.length > 0;
    },
    async listSuppressions() {
      const result = await pool.query<SuppressionRow>(
        `SELECT ${SUPPRESSION_COLUMNS} FROM notification_suppressions ORDER BY created_at DESC, id DESC`,
      );

      return result.rows.map(mapSuppressionRow);
    },
    async getSuppressionById(id) {
      const result = await pool.query<SuppressionRow>(
        `SELECT ${SUPPRESSION_COLUMNS} FROM notification_suppressions WHERE id = $1 LIMIT 1`,
        [id],
      );

      return result.rows[0] ? mapSuppressionRow(result.rows[0]) : undefined;
    },
    async removeSuppression(id) {
      const result = await pool.query("DELETE FROM notification_suppressions WHERE id = $1", [id]);

      return (result.rowCount ?? 0) > 0;
    },
  };
}

export function getPostgresNotificationSuppressionRepository(): NotificationSuppressionRepository {
  globalThis.__okkhorPostgresNotificationSuppressionRepository ??= createPostgresNotificationSuppressionRepository(
    getPool(),
  );

  return globalThis.__okkhorPostgresNotificationSuppressionRepository;
}

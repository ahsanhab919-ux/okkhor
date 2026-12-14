import type { Pool } from "pg";

import type {
  CreateNotificationResult,
  Notification,
  NotificationCategory,
  NotificationParams,
  NotificationRepository,
  NotificationType,
} from "@/src/modules/notifications/domain/notification-types";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

type PostgresNotificationRow = {
  id: string;
  recipient_id: string;
  type: NotificationType;
  category: NotificationCategory | null;
  title: string;
  body: string;
  href: string;
  dedupe_key: string;
  read_at: Date | string | null;
  created_at: Date | string;
  params: NotificationParams | null;
};

declare global {
  var __okkhorPostgresNotificationRepository: NotificationRepository | undefined;
}

/** Renders a `timestamptz` (a `Date` from `pg`) or a stored string as an ISO-8601 instant. */
function toIso(value: Date | string | null): string | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }

  return value instanceof Date ? value.toISOString() : value;
}

function toIsoRequired(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

function mapNotificationRow(row: PostgresNotificationRow): Notification {
  return {
    id: row.id,
    recipientId: row.recipient_id,
    type: row.type,
    category: row.category ?? undefined,
    title: row.title,
    body: row.body,
    href: row.href,
    dedupeKey: row.dedupe_key,
    params: row.params ?? undefined,
    readAt: toIso(row.read_at),
    createdAt: toIsoRequired(row.created_at),
  };
}

const NOTIFICATION_COLUMNS =
  "id, recipient_id, type, category, title, body, href, dedupe_key, read_at, created_at, params";

function getPool() {
  return getSharedPostgresPool();
}

function createPostgresNotificationRepository(pool: Pool): NotificationRepository {
  async function selectByDedupeKey(recipientId: string, dedupeKey: string): Promise<Notification | undefined> {
    const result = await pool.query<PostgresNotificationRow>(
      `SELECT ${NOTIFICATION_COLUMNS} FROM notifications WHERE recipient_id = $1 AND dedupe_key = $2 LIMIT 1`,
      [recipientId, dedupeKey],
    );

    return result.rows[0] ? mapNotificationRow(result.rows[0]) : undefined;
  }

  return {
    async createNotification(notification): Promise<CreateNotificationResult> {
      const inserted = await pool.query<PostgresNotificationRow>(
        `
          INSERT INTO notifications (id, recipient_id, type, category, title, body, href, dedupe_key, read_at, created_at, params)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
          ON CONFLICT (recipient_id, dedupe_key) DO NOTHING
          RETURNING ${NOTIFICATION_COLUMNS}
        `,
        [
          notification.id,
          notification.recipientId,
          notification.type,
          notification.category ?? null,
          notification.title,
          notification.body,
          notification.href,
          notification.dedupeKey,
          notification.readAt ?? null,
          notification.createdAt,
          notification.params ? JSON.stringify(notification.params) : null,
        ],
      );

      if (inserted.rows[0]) {
        return { notification: mapNotificationRow(inserted.rows[0]), created: true };
      }

      const existing = await selectByDedupeKey(notification.recipientId, notification.dedupeKey);

      return { notification: existing ?? notification, created: false };
    },
    async listNotifications(recipientId, { limit, cursor, category, unread }) {
      const values: unknown[] = [recipientId];
      const conditions: string[] = ["recipient_id = $1"];

      if (category) {
        values.push(category);
        conditions.push(`category = $${values.length}`);
      }

      if (unread) {
        conditions.push("read_at IS NULL");
      }

      if (cursor) {
        values.push(cursor.createdAt, cursor.id);
        // Strictly-older keyset edge: `(created_at, id)` resumes after the last row of the page,
        // with `id` breaking a `created_at` tie — the same predicate the community feed uses.
        conditions.push(`(created_at, id) < ($${values.length - 1}, $${values.length})`);
      }

      values.push(limit);

      const result = await pool.query<PostgresNotificationRow>(
        `
          SELECT ${NOTIFICATION_COLUMNS}
          FROM notifications
          WHERE ${conditions.join(" AND ")}
          ORDER BY created_at DESC, id DESC
          LIMIT $${values.length}
        `,
        values,
      );

      return result.rows.map(mapNotificationRow);
    },
    async deleteNotification(id) {
      const result = await pool.query("DELETE FROM notifications WHERE id = $1", [id]);

      return (result.rowCount ?? 0) > 0;
    },
    async getNotificationById(id) {
      const result = await pool.query<PostgresNotificationRow>(
        `SELECT ${NOTIFICATION_COLUMNS} FROM notifications WHERE id = $1 LIMIT 1`,
        [id],
      );

      return result.rows[0] ? mapNotificationRow(result.rows[0]) : undefined;
    },
    async countUnread(recipientId) {
      const result = await pool.query<{ unread: string }>(
        "SELECT COUNT(*)::text AS unread FROM notifications WHERE recipient_id = $1 AND read_at IS NULL",
        [recipientId],
      );

      return Number.parseInt(result.rows[0]?.unread ?? "0", 10);
    },
    async markNotificationRead(id, readAt) {
      const updated = await pool.query<PostgresNotificationRow>(
        `
          UPDATE notifications
          SET read_at = $1
          WHERE id = $2 AND read_at IS NULL
          RETURNING ${NOTIFICATION_COLUMNS}
        `,
        [readAt, id],
      );

      if (updated.rows[0]) {
        return mapNotificationRow(updated.rows[0]);
      }

      const existing = await pool.query<PostgresNotificationRow>(
        `SELECT ${NOTIFICATION_COLUMNS} FROM notifications WHERE id = $1 LIMIT 1`,
        [id],
      );

      return existing.rows[0] ? mapNotificationRow(existing.rows[0]) : undefined;
    },
    async markAllNotificationsRead(recipientId, readAt) {
      const result = await pool.query(
        "UPDATE notifications SET read_at = $1 WHERE recipient_id = $2 AND read_at IS NULL",
        [readAt, recipientId],
      );

      return result.rowCount ?? 0;
    },
  };
}

export function getPostgresNotificationRepository(): NotificationRepository {
  if (!globalThis.__okkhorPostgresNotificationRepository) {
    globalThis.__okkhorPostgresNotificationRepository = createPostgresNotificationRepository(getPool());
  }

  return globalThis.__okkhorPostgresNotificationRepository;
}

import type { Pool } from "pg";

import type {
  Announcement,
  AnnouncementChannel,
  AnnouncementRepository,
  AnnouncementSegment,
  AnnouncementStatus,
} from "@/src/modules/communications/domain/announcement-types";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";
import { appendOutboxEvent, withTransaction } from "@/src/modules/platform/infrastructure/outbox";

type PostgresAnnouncementRow = {
  id: string;
  title: string;
  body: string;
  segment: AnnouncementSegment;
  channel: AnnouncementChannel;
  status: AnnouncementStatus;
  created_by: string;
  created_at: Date | string;
  updated_at: Date | string;
};

const ANNOUNCEMENT_COLUMNS = "id, title, body, segment, channel, status, created_by, created_at, updated_at";

declare global {
  var __okkhorPostgresAnnouncementRepository: AnnouncementRepository | undefined;
}

/** Ceiling for the admin announcements list, a display-only read no public surface depends on. */
const ANNOUNCEMENT_LIST_LIMIT = 200;

/** Renders a `timestamptz` (a `Date` from `pg`) or a stored string as an ISO-8601 instant. */
function toIsoRequired(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

function mapAnnouncementRow(row: PostgresAnnouncementRow): Announcement {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    segment: row.segment,
    channel: row.channel,
    status: row.status,
    createdBy: row.created_by,
    createdAt: toIsoRequired(row.created_at),
    updatedAt: toIsoRequired(row.updated_at),
  };
}

function getPool() {
  return getSharedPostgresPool();
}

function createPostgresAnnouncementRepository(pool: Pool): AnnouncementRepository {
  return {
    async createAnnouncement(announcement) {
      const result = await pool.query<PostgresAnnouncementRow>(
        `
          INSERT INTO announcements (id, title, body, segment, channel, status, created_by, created_at, updated_at)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
          RETURNING ${ANNOUNCEMENT_COLUMNS}
        `,
        [
          announcement.id,
          announcement.title,
          announcement.body,
          announcement.segment,
          announcement.channel,
          announcement.status,
          announcement.createdBy,
          announcement.createdAt,
          announcement.updatedAt,
        ],
      );

      return result.rows[0] ? mapAnnouncementRow(result.rows[0]) : announcement;
    },
    async listAnnouncements() {
      const result = await pool.query<PostgresAnnouncementRow>(
        `
          SELECT ${ANNOUNCEMENT_COLUMNS}
          FROM announcements
          ORDER BY created_at DESC, id DESC
          LIMIT $1
        `,
        [ANNOUNCEMENT_LIST_LIMIT],
      );

      return result.rows.map(mapAnnouncementRow);
    },
    async getAnnouncementById(id) {
      const result = await pool.query<PostgresAnnouncementRow>(
        `
          SELECT ${ANNOUNCEMENT_COLUMNS}
          FROM announcements
          WHERE id = $1
        `,
        [id],
      );

      return result.rows[0] ? mapAnnouncementRow(result.rows[0]) : undefined;
    },
    async updateAnnouncementStatus(id, status, updatedAt, event) {
      return withTransaction(async (client) => {
        const result = await client.query<PostgresAnnouncementRow>(
          `
            UPDATE announcements
            SET status = $2, updated_at = $3
            WHERE id = $1
            RETURNING ${ANNOUNCEMENT_COLUMNS}
          `,
          [id, status, updatedAt],
        );

        const row = result.rows[0];

        if (!row) {
          return undefined;
        }

        if (event) {
          await appendOutboxEvent(client, event);
        }

        return mapAnnouncementRow(row);
      });
    },
  };
}

export function getPostgresAnnouncementRepository(): AnnouncementRepository {
  if (!globalThis.__okkhorPostgresAnnouncementRepository) {
    globalThis.__okkhorPostgresAnnouncementRepository = createPostgresAnnouncementRepository(getPool());
  }

  return globalThis.__okkhorPostgresAnnouncementRepository;
}

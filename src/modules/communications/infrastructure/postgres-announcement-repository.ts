import { Pool } from "pg";

import type {
  Announcement,
  AnnouncementChannel,
  AnnouncementRepository,
  AnnouncementSegment,
  AnnouncementStatus,
} from "@/src/modules/communications/domain/announcement-types";
import { getPostgresPoolConfig } from "@/src/modules/platform/infrastructure/postgres-config";

type PostgresAnnouncementRow = {
  id: string;
  title: string;
  body: string;
  segment: AnnouncementSegment;
  channel: AnnouncementChannel;
  status: AnnouncementStatus;
  created_by: string;
  created_at: string;
  updated_at: string;
};

const ANNOUNCEMENT_COLUMNS = "id, title, body, segment, channel, status, created_by, created_at, updated_at";

declare global {
  var __okkhorAnnouncementPool: Pool | undefined;
  var __okkhorPostgresAnnouncementRepository: AnnouncementRepository | undefined;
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
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function getPool() {
  if (!globalThis.__okkhorAnnouncementPool) {
    globalThis.__okkhorAnnouncementPool = new Pool(getPostgresPoolConfig());
  }

  return globalThis.__okkhorAnnouncementPool;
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
        `,
      );

      return result.rows.map(mapAnnouncementRow);
    },
    async updateAnnouncementStatus(id, status, updatedAt) {
      const result = await pool.query<PostgresAnnouncementRow>(
        `
          UPDATE announcements
          SET status = $2, updated_at = $3
          WHERE id = $1
          RETURNING ${ANNOUNCEMENT_COLUMNS}
        `,
        [id, status, updatedAt],
      );

      return result.rows[0] ? mapAnnouncementRow(result.rows[0]) : undefined;
    },
  };
}

export function getPostgresAnnouncementRepository(): AnnouncementRepository {
  if (!globalThis.__okkhorPostgresAnnouncementRepository) {
    globalThis.__okkhorPostgresAnnouncementRepository = createPostgresAnnouncementRepository(getPool());
  }

  return globalThis.__okkhorPostgresAnnouncementRepository;
}

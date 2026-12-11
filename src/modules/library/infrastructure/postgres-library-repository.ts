import type { Pool } from "pg";

import type { LibraryRepository, SavedItem } from "@/src/modules/library/domain/library-types";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

type PostgresSavedItemRow = {
  user_id: string;
  item_id: string;
  saved_at: Date | string;
};

declare global {
  var __okkhorPostgresLibraryRepository: LibraryRepository | undefined;
}

/** Renders a `timestamptz` (a `Date` from `pg`) or a stored string as an ISO-8601 instant. */
function toIsoRequired(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

function mapSavedItemRow(row: PostgresSavedItemRow): SavedItem {
  return {
    userId: row.user_id,
    itemId: row.item_id,
    savedAt: toIsoRequired(row.saved_at),
  };
}

function getPool() {
  return getSharedPostgresPool();
}

function createPostgresLibraryRepository(pool: Pool): LibraryRepository {
  return {
    async listSavedItems(userId, { limit }) {
      const result = await pool.query<PostgresSavedItemRow>(
        `
          SELECT user_id, item_id, saved_at
          FROM saved_items
          WHERE user_id = $1
          ORDER BY saved_at DESC, item_id DESC
          LIMIT $2
        `,
        [userId, limit],
      );

      return result.rows.map(mapSavedItemRow);
    },
    async isItemSaved(userId, itemId) {
      const result = await pool.query(
        "SELECT 1 FROM saved_items WHERE user_id = $1 AND item_id = $2 LIMIT 1",
        [userId, itemId],
      );

      return (result.rowCount ?? 0) > 0;
    },
    async countSavedItems(userId) {
      const result = await pool.query<{ count: string }>(
        "SELECT COUNT(*)::text AS count FROM saved_items WHERE user_id = $1",
        [userId],
      );

      return Number(result.rows[0]?.count ?? 0);
    },
    async saveItem(item) {
      const inserted = await pool.query<PostgresSavedItemRow>(
        `
          INSERT INTO saved_items (user_id, item_id, saved_at)
          VALUES ($1, $2, $3)
          ON CONFLICT (user_id, item_id) DO NOTHING
          RETURNING user_id, item_id, saved_at
        `,
        [item.userId, item.itemId, item.savedAt],
      );

      if (inserted.rows[0]) {
        return { item: mapSavedItemRow(inserted.rows[0]), created: true };
      }

      const existing = await pool.query<PostgresSavedItemRow>(
        "SELECT user_id, item_id, saved_at FROM saved_items WHERE user_id = $1 AND item_id = $2 LIMIT 1",
        [item.userId, item.itemId],
      );

      return {
        item: existing.rows[0] ? mapSavedItemRow(existing.rows[0]) : item,
        created: false,
      };
    },
    async removeSavedItem(userId, itemId) {
      const result = await pool.query("DELETE FROM saved_items WHERE user_id = $1 AND item_id = $2", [
        userId,
        itemId,
      ]);

      return (result.rowCount ?? 0) > 0;
    },
  };
}

export function getPostgresLibraryRepository(): LibraryRepository {
  if (!globalThis.__okkhorPostgresLibraryRepository) {
    globalThis.__okkhorPostgresLibraryRepository = createPostgresLibraryRepository(getPool());
  }

  return globalThis.__okkhorPostgresLibraryRepository;
}

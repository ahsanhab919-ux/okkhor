import type { Pool } from "pg";

import type {
  ArchiveTheme,
  MemberPreferences,
  SettingsRepository,
  WeeklyRoundupRecipient,
} from "@/src/modules/settings/domain/settings-types";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

type PostgresMemberPreferencesRow = {
  user_id: string;
  theme: ArchiveTheme;
  font_scale: number;
  email_dispatch: boolean;
  system_push: boolean;
  weekly_roundups: boolean;
  screen_reader_optimized: boolean;
  notify_security: boolean;
  notify_membership: boolean;
  notify_content: boolean;
  notify_community: boolean;
  notify_sessions: boolean;
  brand_sound: boolean;
  updated_at: Date | string;
};

type PostgresWeeklyRoundupRecipientRow = {
  user_id: string;
  email_dispatch: boolean;
};

declare global {
  var __okkhorPostgresSettingsRepository: SettingsRepository | undefined;
}

/** Renders a `timestamptz` (a `Date` from `pg`) or a stored string as an ISO-8601 instant. */
function toIsoRequired(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

function mapPreferencesRow(row: PostgresMemberPreferencesRow): MemberPreferences {
  return {
    userId: row.user_id,
    theme: row.theme,
    fontScale: row.font_scale,
    emailDispatch: row.email_dispatch,
    systemPush: row.system_push,
    weeklyRoundups: row.weekly_roundups,
    screenReaderOptimized: row.screen_reader_optimized,
    notifySecurity: row.notify_security,
    notifyMembership: row.notify_membership,
    notifyContent: row.notify_content,
    notifyCommunity: row.notify_community,
    notifySessions: row.notify_sessions,
    brandSound: row.brand_sound,
    updatedAt: toIsoRequired(row.updated_at),
  };
}

function mapWeeklyRoundupRecipientRow(
  row: PostgresWeeklyRoundupRecipientRow,
): WeeklyRoundupRecipient {
  return {
    userId: row.user_id,
    emailDispatch: row.email_dispatch,
  };
}

function getPool() {
  return getSharedPostgresPool();
}

function createPostgresSettingsRepository(pool: Pool): SettingsRepository {
  return {
    async getPreferences(userId) {
      const result = await pool.query<PostgresMemberPreferencesRow>(
        `
          SELECT user_id, theme, font_scale, email_dispatch, system_push,
                 weekly_roundups, screen_reader_optimized,
                 notify_security, notify_membership, notify_content,
                 notify_community, notify_sessions, brand_sound, updated_at
          FROM member_preferences
          WHERE user_id = $1
          LIMIT 1
        `,
        [userId],
      );

      return result.rows[0] ? mapPreferencesRow(result.rows[0]) : undefined;
    },
    async upsertPreferences(preferences) {
      const result = await pool.query<PostgresMemberPreferencesRow>(
        `
          INSERT INTO member_preferences (
            user_id, theme, font_scale, email_dispatch, system_push,
            weekly_roundups, screen_reader_optimized,
            notify_security, notify_membership, notify_content,
            notify_community, notify_sessions, brand_sound, updated_at
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
          ON CONFLICT (user_id) DO UPDATE SET
            theme = EXCLUDED.theme,
            font_scale = EXCLUDED.font_scale,
            email_dispatch = EXCLUDED.email_dispatch,
            system_push = EXCLUDED.system_push,
            weekly_roundups = EXCLUDED.weekly_roundups,
            screen_reader_optimized = EXCLUDED.screen_reader_optimized,
            notify_security = EXCLUDED.notify_security,
            notify_membership = EXCLUDED.notify_membership,
            notify_content = EXCLUDED.notify_content,
            notify_community = EXCLUDED.notify_community,
            notify_sessions = EXCLUDED.notify_sessions,
            brand_sound = EXCLUDED.brand_sound,
            updated_at = EXCLUDED.updated_at
          RETURNING user_id, theme, font_scale, email_dispatch, system_push,
                    weekly_roundups, screen_reader_optimized,
                    notify_security, notify_membership, notify_content,
                    notify_community, notify_sessions, brand_sound, updated_at
        `,
        [
          preferences.userId,
          preferences.theme,
          preferences.fontScale,
          preferences.emailDispatch,
          preferences.systemPush,
          preferences.weeklyRoundups,
          preferences.screenReaderOptimized,
          preferences.notifySecurity,
          preferences.notifyMembership,
          preferences.notifyContent,
          preferences.notifyCommunity,
          preferences.notifySessions,
          preferences.brandSound,
          preferences.updatedAt,
        ],
      );

      return result.rows[0] ? mapPreferencesRow(result.rows[0]) : preferences;
    },
    async listWeeklyRoundupRecipients() {
      const result = await pool.query<PostgresWeeklyRoundupRecipientRow>(
        `
          SELECT user_id, email_dispatch
          FROM member_preferences
          WHERE weekly_roundups = true
        `,
      );

      return result.rows.map(mapWeeklyRoundupRecipientRow);
    },
  };
}

export function getPostgresSettingsRepository(): SettingsRepository {
  if (!globalThis.__okkhorPostgresSettingsRepository) {
    globalThis.__okkhorPostgresSettingsRepository = createPostgresSettingsRepository(getPool());
  }

  return globalThis.__okkhorPostgresSettingsRepository;
}

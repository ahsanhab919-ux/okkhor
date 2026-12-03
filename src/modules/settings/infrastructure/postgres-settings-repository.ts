import type { Pool } from "pg";

import type {
  ArchiveTheme,
  MemberPreferences,
  SettingsRepository,
  WeeklyRoundupRecipient,
} from "@/src/modules/settings/domain/settings-types";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";
import { toIsoRequired } from "@/src/modules/platform/infrastructure/timestamp-mapping";

type PostgresMemberPreferencesRow = {
  user_id: string;
  theme: ArchiveTheme;
  font_scale: number;
  email_dispatch: boolean;
  system_push: boolean;
  weekly_roundups: boolean;
  screen_reader_optimized: boolean;
  auto_reconcile_payments: boolean;
  updated_at: Date | string;
};

type PostgresWeeklyRoundupRecipientRow = {
  user_id: string;
  email_dispatch: boolean;
};

declare global {
  var __okkhorPostgresSettingsRepository: SettingsRepository | undefined;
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
    autoReconcilePayments: row.auto_reconcile_payments,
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
                 weekly_roundups, screen_reader_optimized, auto_reconcile_payments, updated_at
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
            weekly_roundups, screen_reader_optimized, auto_reconcile_payments, updated_at
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
          ON CONFLICT (user_id) DO UPDATE SET
            theme = EXCLUDED.theme,
            font_scale = EXCLUDED.font_scale,
            email_dispatch = EXCLUDED.email_dispatch,
            system_push = EXCLUDED.system_push,
            weekly_roundups = EXCLUDED.weekly_roundups,
            screen_reader_optimized = EXCLUDED.screen_reader_optimized,
            auto_reconcile_payments = EXCLUDED.auto_reconcile_payments,
            updated_at = EXCLUDED.updated_at
          RETURNING user_id, theme, font_scale, email_dispatch, system_push,
                    weekly_roundups, screen_reader_optimized, auto_reconcile_payments, updated_at
        `,
        [
          preferences.userId,
          preferences.theme,
          preferences.fontScale,
          preferences.emailDispatch,
          preferences.systemPush,
          preferences.weeklyRoundups,
          preferences.screenReaderOptimized,
          preferences.autoReconcilePayments,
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

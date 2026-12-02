import type { ArchiveTheme, MemberPreferences } from "@/src/modules/settings/domain/settings-types";

export type SettingsStorageDriver = "auto" | "memory" | "postgres";

/**
 * The defaults a member sees before they save anything, matching the Stitch "Member Settings"
 * screen: a dark archive theme, a 16px base size, email dispatch and system push on, and weekly
 * roundups and screen-reader optimization off.
 */
export const DEFAULT_ARCHIVE_THEME: ArchiveTheme = "dark";
export const DEFAULT_FONT_SCALE = 16;
export const DEFAULT_EMAIL_DISPATCH = true;
export const DEFAULT_SYSTEM_PUSH = true;
export const DEFAULT_WEEKLY_ROUNDUPS = false;
export const DEFAULT_SCREEN_READER_OPTIMIZED = false;
/** The billing page only re-checks pending payments when the member opts in (`D2` review). */
export const DEFAULT_AUTO_RECONCILE_PAYMENTS = false;

/** The settings/storage layer selection (`auto | memory | postgres`), read once in `infrastructure`. */
export function resolveSettingsRepositoryDriver(): SettingsStorageDriver {
  const driver = process.env.SETTINGS_STORAGE_DRIVER;

  if (driver === "memory" || driver === "postgres") {
    return driver;
  }

  return "auto";
}

/** The default preferences for a member who has never saved any, stamped with `updatedAt`. */
export function createDefaultPreferences(userId: string, updatedAt: string): MemberPreferences {
  return {
    userId,
    theme: DEFAULT_ARCHIVE_THEME,
    fontScale: DEFAULT_FONT_SCALE,
    emailDispatch: DEFAULT_EMAIL_DISPATCH,
    systemPush: DEFAULT_SYSTEM_PUSH,
    weeklyRoundups: DEFAULT_WEEKLY_ROUNDUPS,
    screenReaderOptimized: DEFAULT_SCREEN_READER_OPTIMIZED,
    autoReconcilePayments: DEFAULT_AUTO_RECONCILE_PAYMENTS,
    updatedAt,
  };
}

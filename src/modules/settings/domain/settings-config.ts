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
export const DEFAULT_NOTIFY_SECURITY = true;
export const DEFAULT_NOTIFY_MEMBERSHIP = true;
export const DEFAULT_NOTIFY_CONTENT = true;
export const DEFAULT_NOTIFY_COMMUNITY = true;
export const DEFAULT_NOTIFY_SESSIONS = true;
/**
 * The post-sign-in brand sting plays its sonic logo by default: it follows the member's own sign-in
 * gesture, so it is expected rather than intrusive. Members opt out via the Settings toggle.
 */
export const DEFAULT_BRAND_SOUND = true;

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
    notifySecurity: DEFAULT_NOTIFY_SECURITY,
    notifyMembership: DEFAULT_NOTIFY_MEMBERSHIP,
    notifyContent: DEFAULT_NOTIFY_CONTENT,
    notifyCommunity: DEFAULT_NOTIFY_COMMUNITY,
    notifySessions: DEFAULT_NOTIFY_SESSIONS,
    brandSound: DEFAULT_BRAND_SOUND,
    updatedAt,
  };
}

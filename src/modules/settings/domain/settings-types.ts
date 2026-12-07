import type { UserRole } from "@/src/modules/identity/domain/auth-types";

/** The archive theme a member has chosen. A live light rendering is deferred (slice note §4). */
export type ArchiveTheme = "dark" | "light" | "system";

/**
 * A member's persisted account preferences. Its identity is `userId`, so it carries no surrogate id.
 * The display name and email live in `identity` (`UserProfile`) and are edited through identity's
 * own PATCH; this entity holds only what the `settings` module owns.
 */
export type MemberPreferences = {
  userId: string;
  theme: ArchiveTheme;
  /** The preferred base font size in pixels, `12`–`24` (the Stitch "Compact ↔ Spacious" slider). */
  fontScale: number;
  emailDispatch: boolean;
  systemPush: boolean;
  weeklyRoundups: boolean;
  screenReaderOptimized: boolean;
  /**
   * Per-category notification toggles (`§5.3`, `D8`). Security is transactional and never muted, so
   * `notifySecurity` is persisted for completeness but is not consultable by the delivery gate
   * (`D9`).
   */
  notifySecurity: boolean;
  notifyMembership: boolean;
  notifyContent: boolean;
  notifyCommunity: boolean;
  notifySessions: boolean;
  /**
   * Whether the post-sign-in brand sting may play its sonic logo. Its visuals are unaffected — the
   * preference gates audio only, and the sting mirrors this value to
   * `localStorage['okkhor_brand_sound']` so the shell can honour it without a round-trip.
   */
  brandSound: boolean;
  updatedAt: string;
};

/**
 * The acting member, passed into settings use cases as plain data. The module treats it as an
 * opaque actor; the app layer resolves it from the identity module.
 */
export type SettingsActor = {
  id: string;
  roles: UserRole[];
};

/** A partial preference update; absent fields keep their stored value. */
export type UpdatePreferencesInput = {
  theme?: ArchiveTheme;
  fontScale?: number;
  emailDispatch?: boolean;
  systemPush?: boolean;
  weeklyRoundups?: boolean;
  screenReaderOptimized?: boolean;
  notifySecurity?: boolean;
  notifyMembership?: boolean;
  notifyContent?: boolean;
  notifyCommunity?: boolean;
  notifySessions?: boolean;
  brandSound?: boolean;
};

export type SettingsRepository = {
  /** The member's stored preferences, or `undefined` when they have never saved any. */
  getPreferences(userId: string): Promise<MemberPreferences | undefined>;
  /**
   * Writes the member's full preference row, replacing any stored row. Returns the stored row —
   * the caller always passes the merged, complete preferences.
   */
  upsertPreferences(preferences: MemberPreferences): Promise<MemberPreferences>;
  /**
   * The members whose **stored** `weeklyRoundups` is `true`, each with their `emailDispatch` — the
   * weekly-roundups fan-out's recipient set. A member with no stored row is excluded (only an
   * explicit opt-in counts, `weekly-roundups-slice.md` §9.2).
   */
  listWeeklyRoundupRecipients(): Promise<WeeklyRoundupRecipient[]>;
};

/** One opted-in weekly-roundups recipient: the member id and their email-dispatch choice. */
export type WeeklyRoundupRecipient = {
  userId: string;
  emailDispatch: boolean;
};

export type SettingsStore = {
  preferences: Map<string, MemberPreferences>;
};

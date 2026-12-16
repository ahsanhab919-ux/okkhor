import type { NotificationDestination } from "@/src/modules/platform/domain/notification-types";

/**
 * The outcome a notification records. Each value is produced by exactly one producer and never
 * copies moderator- or reporter-only data (`notifications-slice.md` §5, §7).
 */
export type NotificationType =
  | "content_hidden"
  | "report_resolved"
  | "report_dismissed"
  | "reply_posted"
  | "content_approved"
  | "content_changes_requested"
  | "verification_approved"
  | "verification_rejected"
  | "session_confirmed"
  | "session_updated"
  | "session_cancelled"
  | "announcement"
  | "weekly_roundup"
  | "security_new_device"
  | "security_password_changed"
  | "security_reset_requested"
  | "membership_activated"
  | "membership_expiring";

/**
 * The coarse bucket a notification belongs to. The six values drive the member's per-category
 * preferences and the inbox filter chips (`§5.2`, `D8`). Empirical, not user-editable.
 */
export type NotificationCategory =
  | "security"
  | "membership"
  | "content"
  | "community"
  | "sessions"
  | "announcement";

/**
 * The six category buckets in the order the inbox chips render them (`§5.2`). The single list every
 * layer narrows a page by, so a request's `category` and the render order can never drift.
 */
export const NOTIFICATION_CATEGORIES: readonly NotificationCategory[] = [
  "security",
  "membership",
  "content",
  "community",
  "sessions",
  "announcement",
];

/**
 * `type` → `category`, the **single** mapping every layer reads (`D8`, `§5.2`). Exhaustive over the
 * union by construction: a new `NotificationType` is a compile error here until it is mapped. The
 * `security` bucket holds the three transactional `security_*` notices, which are never muted
 * (`D9`); `announcement` has no member preference.
 */
export function categoryForType(type: NotificationType): NotificationCategory {
  switch (type) {
    case "security_new_device":
    case "security_password_changed":
    case "security_reset_requested":
      return "security";
    case "membership_activated":
    case "membership_expiring":
      return "membership";
    case "content_approved":
    case "content_changes_requested":
    case "verification_approved":
    case "verification_rejected":
    case "weekly_roundup":
      return "content";
    case "content_hidden":
    case "report_resolved":
    case "report_dismissed":
    case "reply_posted":
      return "community";
    case "session_confirmed":
    case "session_updated":
    case "session_cancelled":
      return "sessions";
    case "announcement":
      return "announcement";
  }
}

const NOTIFICATION_TYPES: ReadonlySet<string> = new Set<NotificationType>([
  "content_hidden",
  "report_resolved",
  "report_dismissed",
  "reply_posted",
  "content_approved",
  "content_changes_requested",
  "verification_approved",
  "verification_rejected",
  "session_confirmed",
  "session_updated",
  "session_cancelled",
  "announcement",
  "weekly_roundup",
  "security_new_device",
  "security_password_changed",
  "security_reset_requested",
  "membership_activated",
  "membership_expiring",
]);

/** Narrowing guard for values that arrive as plain strings (a stored row, an HTTP body). */
export function isNotificationType(value: unknown): value is NotificationType {
  return typeof value === "string" && NOTIFICATION_TYPES.has(value);
}

/**
 * The interpolation values a system-authored notification carries so its copy can be resolved to
 * the active locale at render time (`bangla-localization-slice.md` §5, §8, §9, §13.3(3)). The
 * stable key is the notification's own `type`; `params` fills the catalog entry's `{name}` tokens.
 */
export type NotificationParams = Record<string, string | number>;

/**
 * A single member notification. It records an *outcome* — a title, a body, and a link — never a copy
 * of the hidden content, the moderation note, or the report's detail.
 */
export type Notification = {
  id: string;
  recipientId: string;
  type: NotificationType;
  title: string;
  body: string;
  href: string;
  /** The item this notification is about; `(recipientId, dedupeKey)` is the idempotency identity. */
  dedupeKey: string;
  /**
   * The values the render layer interpolates into the localized copy. Absent for copy that does not
   * interpolate (and for every legacy row), in which case the stored `title`/`body` are used as-is.
   */
  params?: NotificationParams;
  /**
   * The derived bucket (`categoryForType`), stamped by `createNotification` and persisted for the
   * inbox filter. Absent on legacy rows written before the column existed (`§5.2`, `D8`).
   */
  category?: NotificationCategory;
  readAt?: string;
  createdAt: string;
};

/**
 * The acting member, passed into notifications use cases as plain data. The module treats it as an
 * opaque actor; the app layer resolves it from the identity module.
 */
export type NotificationActor = {
  id: string;
};

/**
 * The input to `createNotification`. `destination` is used for outbound delivery only and is
 * **never persisted**, so contact points never enter the notifications store.
 */
export type CreateNotificationInput = {
  recipientId: string;
  type: NotificationType;
  title: string;
  body: string;
  href: string;
  dedupeKey: string;
  /** The interpolation values the localized copy needs; omitted for copy without placeholders. */
  params?: NotificationParams;
  destination?: NotificationDestination;
};

/**
 * A keyset position in the inbox: the `(createdAt, id)` of the last row a page returned. The next
 * page resumes strictly after it, so a tie on `createdAt` never skips or repeats a row (`§6`).
 */
export type NotificationCursor = {
  createdAt: string;
  id: string;
};

export type ListNotificationsInput = {
  limit?: number;
  /** The keyset cursor's `createdAt`; only meaningful together with `beforeId`. */
  beforeCreatedAt?: string;
  /** The keyset cursor's `id`; only meaningful together with `beforeCreatedAt`. */
  beforeId?: string;
  /** Narrows the page to one category bucket; absent means every bucket. */
  category?: NotificationCategory;
  /** When `true`, returns only unread rows; absent or `false` returns every row. */
  unread?: boolean;
};

export type ListNotificationsOptions = {
  limit: number;
  /** Resumes strictly after this `(createdAt, id)` position, newest-first. */
  cursor?: NotificationCursor;
  /** Narrows the page to one category bucket; absent means every bucket. */
  category?: NotificationCategory;
  /** When `true`, returns only unread rows; absent or `false` returns every row. */
  unread?: boolean;
};

export type CreateNotificationResult = {
  notification: Notification;
  /** `false` when a notification already existed for `(recipientId, dedupeKey)` — no send happens then. */
  created: boolean;
};

export type NotificationRepository = {
  /**
   * Idempotent on `(recipientId, dedupeKey)`; never duplicates. Returns the notification that is
   * stored afterwards — the new one, or the pre-existing one — and whether this call created it.
   */
  createNotification(notification: Notification): Promise<CreateNotificationResult>;
  /**
   * The member's notifications, `createdAt` descending then `id` descending, narrowed by the
   * optional `cursor`/`category`/`unread` and truncated to `limit`. Owner-scoped on `recipientId`.
   */
  listNotifications(recipientId: string, options: ListNotificationsOptions): Promise<Notification[]>;
  /** Hard-deletes the notification by id (per-item dismiss). Returns whether a row was removed. */
  deleteNotification(id: string): Promise<boolean>;
  getNotificationById(id: string): Promise<Notification | undefined>;
  /** The number of the recipient's notifications with no `readAt` (the unread badge). */
  countUnread(recipientId: string): Promise<number>;
  /** Sets `readAt` on an unread notification; returns the stored row, or `undefined` when none matched. */
  markNotificationRead(id: string, readAt: string): Promise<Notification | undefined>;
  /** Sets `readAt` on every unread notification of the recipient; returns how many rows changed. */
  markAllNotificationsRead(recipientId: string, readAt: string): Promise<number>;
};

export type NotificationStore = {
  notifications: Map<string, Notification>;
};

/**
 * One composed block of a weekly digest — a heading, the real count of the week's activity it
 * summarises, and the in-app link it points at (`weekly-roundups-slice.md` §5).
 */
export type WeeklyDigestSection = {
  heading: string;
  count: number;
  href: string;
};

/**
 * The plain-data activity the composition root injects into `composeWeeklyDigest`. It carries only
 * the fields the digest reads (an id, its own instant, and a small title), so the `notifications`
 * module never imports `content`, `community`, or `sessions` and the composition stays pure
 * (`weekly-roundups-slice.md` §5, §8).
 */
export type WeeklyDigestActivity = {
  publishedItems: { id: string; title: string; publishedAt?: string }[];
  threads: { id: string; title: string; createdAt: string }[];
  replies: { id: string; threadId: string; createdAt: string }[];
  sessions: { id: string; title: string; scheduledAt: string; status: string }[];
};

/**
 * A composed weekly digest and its resulting copy. `weekKey` is the ISO-8601 week identity (e.g.
 * `2026-W48`) and becomes the notification's `dedupeKey`, so one member receives at most one digest
 * per ISO week (`weekly-roundups-slice.md` §5, §9.1).
 */
export type WeeklyDigest = {
  weekKey: string;
  title: string;
  body: string;
  href: string;
  sections: WeeklyDigestSection[];
  /** The week's real section counts, interpolated into the digest copy at render time. */
  params: NotificationParams;
};

/**
 * The input to `composeWeeklyDigest`: the recipient, the reference instant the digest is composed
 * for, and the week's activity injected as plain data by the composition root.
 */
export type ComposeWeeklyDigestInput = {
  userId: string;
  now: Date;
  activity: WeeklyDigestActivity;
};

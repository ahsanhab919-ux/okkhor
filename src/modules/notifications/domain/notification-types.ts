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
  | "weekly_roundup";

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

export type ListNotificationsInput = {
  limit?: number;
};

export type ListNotificationsOptions = {
  limit: number;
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
  /** The member's notifications, `createdAt` descending then `id` descending, truncated to `limit`. */
  listNotifications(recipientId: string, options: ListNotificationsOptions): Promise<Notification[]>;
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

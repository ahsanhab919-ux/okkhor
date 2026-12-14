import type { Notification, NotificationCursor } from "./notification-types";

/** The keyset position of a notification: its `(createdAt, id)` (`§6`). */
export function notificationCursorOf(notification: Notification): NotificationCursor {
  return { createdAt: notification.createdAt, id: notification.id };
}

/**
 * Whether a notification sorts strictly after `cursor` in the inbox order (`createdAt` descending,
 * then `id` descending) — i.e. it belongs on the next page. Mirrors the community thread cursor's
 * tie-break, so a page boundary that falls inside a `createdAt` tie never skips or repeats a row.
 */
export function isNotificationAfterCursor(
  notification: Notification,
  cursor: NotificationCursor,
): boolean {
  if (notification.createdAt !== cursor.createdAt) {
    return notification.createdAt < cursor.createdAt;
  }

  return notification.id < cursor.id;
}

/**
 * The cursor for the next page when a page came back exactly full (so more may follow), or `null`
 * when it did not. The GET route and the SSR pages share this, so the island's "Load more" resumes
 * strictly after the last row the first page returned.
 */
export function nextNotificationCursor(
  notifications: Notification[],
  limit: number,
): NotificationCursor | null {
  if (notifications.length === 0 || notifications.length !== limit) {
    return null;
  }

  return notificationCursorOf(notifications[notifications.length - 1]);
}

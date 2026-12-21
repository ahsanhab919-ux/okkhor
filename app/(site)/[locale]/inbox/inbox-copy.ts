import { t, type Locale } from "@/src/modules/experience/i18n";
import type {
  ConsumerInboxGroup,
  ConsumerInboxItem,
  ConsumerInboxLabels,
} from "@/src/modules/experience/ui/consumer/notification-center-screen";
import {
  categoryForType,
  type Notification,
  type NotificationCategory,
  type NotificationType,
} from "@/src/modules/notifications/domain/notification-types";

import { resolveNotificationCopy } from "../../../notification-copy";

/**
 * The glyph and accent a notification's real `type` renders in the feed (okhor-new draws one per
 * kind). A negative outcome — a hidden thread, a rejected verification, a cancelled session — takes
 * the tertiary accent; a positive or neutral outcome takes the primary one.
 */
const TYPE_ART: Record<NotificationType, { icon: string; accent: "primary" | "tertiary" }> = {
  content_hidden: { icon: "visibility_off", accent: "tertiary" },
  report_resolved: { icon: "check_circle", accent: "primary" },
  report_dismissed: { icon: "cancel", accent: "tertiary" },
  reply_posted: { icon: "forum", accent: "primary" },
  content_approved: { icon: "check_circle", accent: "primary" },
  content_changes_requested: { icon: "edit_note", accent: "tertiary" },
  verification_approved: { icon: "verified", accent: "primary" },
  verification_rejected: { icon: "gpp_bad", accent: "tertiary" },
  session_confirmed: { icon: "event_available", accent: "primary" },
  session_updated: { icon: "event_repeat", accent: "primary" },
  session_cancelled: { icon: "event_busy", accent: "tertiary" },
  announcement: { icon: "campaign", accent: "primary" },
  weekly_roundup: { icon: "summarize", accent: "primary" },
  security_new_device: { icon: "gpp_maybe", accent: "primary" },
  security_password_changed: { icon: "lock_reset", accent: "primary" },
  security_reset_requested: { icon: "lock_open", accent: "tertiary" },
  membership_activated: { icon: "workspace_premium", accent: "primary" },
  membership_expiring: { icon: "event_busy", accent: "tertiary" },
};

/** The BCP-47 tag each supported locale formats its dates with. */
const LOCALE_TAG: Record<Locale, string> = { en: "en-US", bn: "bn-BD" };

const DAY_MS = 86_400_000;

function startOfDay(value: Date): number {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
}

/**
 * The recency bucket, derived from the notification's real `createdAt`: today, within the last
 * seven days (but not today), or older. A future or unparseable instant falls into `today`, so the
 * row is never dropped.
 */
function groupOf(createdAt: string, now: Date): ConsumerInboxGroup {
  const day = startOfDay(new Date(createdAt));
  const today = startOfDay(now);

  if (Number.isNaN(day) || day >= today) {
    return "today";
  }

  return day >= today - 7 * DAY_MS ? "earlierThisWeek" : "archiveUpdates";
}

/** Formats the notification's instant in the active locale, so the island formats nothing itself. */
function formatTimestamp(createdAt: string, locale: Locale): string {
  const date = new Date(createdAt);

  if (Number.isNaN(date.getTime())) {
    return createdAt;
  }

  return new Intl.DateTimeFormat(LOCALE_TAG[locale], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

/**
 * Reduces the stored notifications to the plain rows the inbox island renders (`ADR-002`): the
 * localized title/body (`resolveNotificationCopy`, so `announcement` rows keep their stored copy),
 * the type glyph and accent, and a locale-formatted timestamp — every value a plain string.
 */
export function toInboxItems(
  notifications: Notification[],
  locale: Locale,
  now: Date = new Date(),
): ConsumerInboxItem[] {
  return notifications.map((notification) => {
    const copy = resolveNotificationCopy(locale, notification);
    const art = TYPE_ART[notification.type];

    return {
      id: notification.id,
      title: copy.title,
      body: copy.body,
      href: notification.href,
      read: Boolean(notification.readAt),
      timestamp: formatTimestamp(notification.createdAt, locale),
      icon: art.icon,
      accent: art.accent,
      group: groupOf(notification.createdAt, now),
      category: categoryForType(notification.type),
    };
  });
}

/**
 * Resolves the inbox island's copy in the active locale. The status line picks the unread count or
 * the "all caught up" phrase server-side, so the island renders the choice and never formats a
 * count of its own.
 */
export function inboxLabels(locale: Locale, unreadCount: number): ConsumerInboxLabels {
  return {
    title: t(locale, "library.inbox.title"),
    status:
      unreadCount > 0
        ? t(locale, "library.inbox.unread", { count: unreadCount })
        : t(locale, "library.inbox.allCaughtUp"),
    markAllRead: t(locale, "library.inbox.markAllRead"),
    marking: t(locale, "library.inbox.marking"),
    error: t(locale, "library.inbox.error"),
    unreadDot: t(locale, "library.inbox.unreadDot"),
    groupToday: t(locale, "library.inbox.group.today"),
    groupEarlierThisWeek: t(locale, "library.inbox.group.earlierThisWeek"),
    groupArchiveUpdates: t(locale, "library.inbox.group.archiveUpdates"),
    emptyTitle: t(locale, "library.inbox.empty.title"),
    emptyLead: t(locale, "library.inbox.empty.lead"),
    filterAll: t(locale, "library.inbox.filter.all"),
    filterUnread: t(locale, "library.inbox.filter.unread"),
    filterEmpty: t(locale, "library.inbox.filter.empty"),
    loadMore: t(locale, "library.inbox.loadMore"),
    loadingMore: t(locale, "library.inbox.loadingMore"),
    dismiss: t(locale, "library.inbox.dismiss"),
    categoryLabels: {
      security: t(locale, "library.inbox.filter.security"),
      membership: t(locale, "library.inbox.filter.membership"),
      content: t(locale, "library.inbox.filter.content"),
      community: t(locale, "library.inbox.filter.community"),
      sessions: t(locale, "library.inbox.filter.sessions"),
      announcement: t(locale, "library.inbox.filter.announcement"),
    },
  };
}

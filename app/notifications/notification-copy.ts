import { catalogs, t, type Locale, type MessageKey } from "@/src/modules/experience/i18n";
import type { Notification } from "@/src/modules/notifications/domain/notification-types";

/**
 * Resolves a persisted notification's `title`/`body` to the active locale at **render** time,
 * without rewriting the stored row (`bangla-localization-slice.md` §5, §8, §9, §13.3(3)). The
 * stable key is the notification's own `type`.
 *
 * The stored `title`/`body` are the system-authored English written by the producers (and the
 * delivery copy); the `notification` catalog carries the localized copy. When the `en` catalog has
 * no `notification.<type>.title` entry — `announcement` (human-authored, §3/§4/§13.2) or any legacy
 * row — the stored copy is returned verbatim, so nothing untranslatable is touched.
 */
export function resolveNotificationCopy(
  locale: Locale,
  notification: Notification,
): { title: string; body: string } {
  const enCatalog: Record<string, string | undefined> = catalogs.en;
  const titleKey = `notification.${notification.type}.title` as MessageKey;

  if (enCatalog[titleKey] === undefined) {
    return { title: notification.title, body: notification.body };
  }

  const bodyKey = `notification.${notification.type}.body` as MessageKey;

  return {
    title: t(locale, titleKey, notification.params),
    body: t(locale, bodyKey, notification.params),
  };
}

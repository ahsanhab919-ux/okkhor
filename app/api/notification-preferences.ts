import {
  categoryForType,
  type NotificationType,
} from "@/src/modules/notifications/domain/notification-types";
import type { NotificationDestination } from "@/src/modules/platform/domain/notification-types";
import { getPreferences } from "@/src/modules/settings/application/settings-service";
import type { MemberPreferences } from "@/src/modules/settings/domain/settings-types";

/**
 * Composition-root seam: joins `settings` and the notification producers without either module
 * importing the other. Every producer helper under `app/api/**` calls `resolveNotificationDelivery`
 * before it writes a row, so a member's saved `MemberPreferences` actually govern delivery
 * (`notification-preferences-slice.md` §5, §8, §13 decision 1; `account-identity-hub-design.md` §5.3).
 *
 * A preferences-read failure is **logged and swallowed here, failing open**: the gate returns
 * "deliver as normal", so a failure to read preferences can never fail the action a notification
 * reports on, and never silently drops a notification the member would otherwise have received
 * (`notification-preferences-slice.md` §7, §11, §12).
 */

export type NotificationDelivery = {
  /** `false` when the recipient's `systemPush` is off, or their toggle for `type`'s category is off. */
  deliver: boolean;
  /**
   * The target to pass to `createNotification`, with `email` dropped when the recipient's
   * `emailDispatch` is off. The `email` channel skips silently without an address, so dropping it
   * mutes email only and leaves the other channel kinds untouched
   * (`notification-preferences-slice.md` §5, §13 decision 2).
   */
  destination: NotificationDestination | undefined;
};

/**
 * The preference flag governing each discretionary category. `security` and `announcement` have no
 * toggle — `security` is transactional and `announcement` is operator-authored — so both are
 * **never muted** (`account-identity-hub-design.md` §5.2, `D9`). Each toggle is compared `=== false`
 * so an absent field (a stored row that predates the column) fails **open**: an unknown preference
 * never silences a notification.
 */
function isCategoryMuted(preferences: MemberPreferences, type: NotificationType): boolean {
  switch (categoryForType(type)) {
    case "security":
    case "announcement":
      return false;
    case "membership":
      return preferences.notifyMembership === false;
    case "content":
      return preferences.notifyContent === false;
    case "community":
      return preferences.notifyCommunity === false;
    case "sessions":
      return preferences.notifySessions === false;
  }
}

/**
 * Resolves whether `recipientId` should receive a `type` notification, and what delivery target to
 * use. A member with no stored row is treated as the module defaults (every flag `true`), so an
 * unsaved member behaves exactly as before the slice. `systemPush = false`, or a per-category toggle
 * off, suppresses the in-app row and — because `createNotification` persists before it delivers —
 * the outbound send as well (`notification-preferences-slice.md` §5, §13 decisions 2 and 6;
 * `account-identity-hub-design.md` §5.3).
 */
export async function resolveNotificationDelivery(
  recipientId: string,
  type: NotificationType,
  destination: NotificationDestination | undefined,
): Promise<NotificationDelivery> {
  let preferences: MemberPreferences;

  try {
    preferences = await getPreferences({ id: recipientId, roles: [] });
  } catch (error) {
    console.error(`[notification] Failed to read the preferences for ${recipientId}; delivering unchanged.`, error);

    return { deliver: true, destination };
  }

  if (!preferences.systemPush) {
    return { deliver: false, destination };
  }

  if (isCategoryMuted(preferences, type)) {
    return { deliver: false, destination };
  }

  if (!preferences.emailDispatch && destination?.email) {
    const rest = { ...destination };
    delete rest.email;

    return { deliver: true, destination: rest };
  }

  return { deliver: true, destination };
}

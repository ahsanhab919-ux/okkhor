import type {
  NotificationSuppression,
  NotificationSuppressionRepository,
  SuppressibleChannel,
} from "@/src/modules/notifications/domain/notification-suppression";

declare global {
  var __okkhorNotificationSuppressionStore: Map<string, NotificationSuppression> | undefined;
}

/**
 * `(channel, address)` is the suppression identity, so the map is keyed by it: a repeat webhook for
 * an address that is already suppressed overwrites in place instead of growing the store.
 */
function suppressionKey(channel: SuppressibleChannel, address: string): string {
  return `${channel}:${address}`;
}

function getSuppressionStore(): Map<string, NotificationSuppression> {
  globalThis.__okkhorNotificationSuppressionStore ??= new Map();

  return globalThis.__okkhorNotificationSuppressionStore;
}

/** Newest first, then `id` descending — the order the administrator surface reads. */
function compareByCreatedAtDesc(left: NotificationSuppression, right: NotificationSuppression): number {
  if (left.createdAt !== right.createdAt) {
    return left.createdAt < right.createdAt ? 1 : -1;
  }

  return left.id === right.id ? 0 : left.id < right.id ? 1 : -1;
}

/** The in-memory suppression repository used under test and during the production build. */
export function getMemoryNotificationSuppressionRepository(): NotificationSuppressionRepository {
  return {
    async addSuppression(suppression) {
      const store = getSuppressionStore();
      const key = suppressionKey(suppression.channel, suppression.address);
      const existing = store.get(key);
      // A re-record of an already-suppressed address keeps the original row's identity and creation
      // instant, refreshing only why and how it was suppressed — so a retried webhook is a no-op
      // that never reorders or duplicates the list.
      const stored: NotificationSuppression = existing
        ? { ...existing, reason: suppression.reason, source: suppression.source }
        : suppression;

      store.set(key, stored);

      return stored;
    },
    async isSuppressed(channel, address) {
      return getSuppressionStore().has(suppressionKey(channel, address));
    },
    async listSuppressions() {
      return [...getSuppressionStore().values()].sort(compareByCreatedAtDesc);
    },
    async getSuppressionById(id) {
      for (const suppression of getSuppressionStore().values()) {
        if (suppression.id === id) {
          return suppression;
        }
      }

      return undefined;
    },
    async removeSuppression(id) {
      const store = getSuppressionStore();

      for (const [key, suppression] of store.entries()) {
        if (suppression.id === id) {
          store.delete(key);

          return true;
        }
      }

      return false;
    },
  };
}

export function resetNotificationSuppressionStoreForTesting() {
  globalThis.__okkhorNotificationSuppressionStore = undefined;
}

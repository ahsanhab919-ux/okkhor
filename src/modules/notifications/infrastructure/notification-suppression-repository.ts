import type { NotificationSuppressionRepository } from "@/src/modules/notifications/domain/notification-suppression";
import { getPostgresNotificationSuppressionRepository } from "@/src/modules/notifications/infrastructure/postgres-notification-suppression-repository";
import { getMemoryNotificationSuppressionRepository } from "@/src/modules/notifications/infrastructure/notification-suppression-store";

type NotificationsStorageDriver = "auto" | "memory" | "postgres";

/** Shares `NOTIFICATIONS_STORAGE_DRIVER` with the inbox store so a module picks one storage mode. */
function getNotificationsStorageDriver(): NotificationsStorageDriver {
  const driver = process.env.NOTIFICATIONS_STORAGE_DRIVER;

  if (driver === "memory" || driver === "postgres") {
    return driver;
  }

  return "auto";
}

export function getNotificationSuppressionRepository(): NotificationSuppressionRepository {
  const driver = getNotificationsStorageDriver();

  if (driver === "memory") {
    return getMemoryNotificationSuppressionRepository();
  }

  if (driver === "postgres") {
    return getPostgresNotificationSuppressionRepository();
  }

  if (process.env.NODE_ENV === "test" || process.env.NEXT_PHASE === "phase-production-build") {
    return getMemoryNotificationSuppressionRepository();
  }

  if (process.env.DATABASE_URL) {
    return getPostgresNotificationSuppressionRepository();
  }

  throw new Error(
    "Notification suppression storage misconfiguration: DATABASE_URL is required outside test environments. Set DATABASE_URL, or set NOTIFICATIONS_STORAGE_DRIVER=memory for local, non-durable work.",
  );
}

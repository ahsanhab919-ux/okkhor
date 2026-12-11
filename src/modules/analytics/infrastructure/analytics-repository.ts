import type { AnalyticsRepository } from "@/src/modules/analytics/domain/analytics-types";
import { getMemoryAnalyticsRepository } from "@/src/modules/analytics/infrastructure/analytics-store";
import { getPostgresAnalyticsRepository } from "@/src/modules/analytics/infrastructure/postgres-analytics-repository";

type AnalyticsStorageDriver = "auto" | "memory" | "postgres";

function getAnalyticsStorageDriver(): AnalyticsStorageDriver {
  const driver = process.env.ANALYTICS_STORAGE_DRIVER;

  if (driver === "memory" || driver === "postgres") {
    return driver;
  }

  return "auto";
}

export function getAnalyticsRepository(): AnalyticsRepository {
  const driver = getAnalyticsStorageDriver();

  if (driver === "memory") {
    return getMemoryAnalyticsRepository();
  }

  if (driver === "postgres") {
    return getPostgresAnalyticsRepository();
  }

  if (process.env.NODE_ENV === "test" || process.env.NEXT_PHASE === "phase-production-build") {
    return getMemoryAnalyticsRepository();
  }

  if (process.env.DATABASE_URL) {
    return getPostgresAnalyticsRepository();
  }

  throw new Error(
    "Analytics storage misconfiguration: DATABASE_URL is required outside test environments. Set DATABASE_URL, or set ANALYTICS_STORAGE_DRIVER=memory for local, non-durable work.",
  );
}

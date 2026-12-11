import type { WatchProgressRepository } from "@/src/modules/watch-progress/domain/watch-progress-types";
import { getPostgresWatchProgressRepository } from "@/src/modules/watch-progress/infrastructure/postgres-watch-progress-repository";
import { getMemoryWatchProgressRepository } from "@/src/modules/watch-progress/infrastructure/watch-progress-store";

type WatchProgressStorageDriver = "auto" | "memory" | "postgres";

function getWatchProgressStorageDriver(): WatchProgressStorageDriver {
  const driver = process.env.WATCH_PROGRESS_STORAGE_DRIVER;

  if (driver === "memory" || driver === "postgres") {
    return driver;
  }

  return "auto";
}

export function getWatchProgressRepository(): WatchProgressRepository {
  const driver = getWatchProgressStorageDriver();

  if (driver === "memory") {
    return getMemoryWatchProgressRepository();
  }

  if (driver === "postgres") {
    return getPostgresWatchProgressRepository();
  }

  if (process.env.NODE_ENV === "test" || process.env.NEXT_PHASE === "phase-production-build") {
    return getMemoryWatchProgressRepository();
  }

  if (process.env.DATABASE_URL) {
    return getPostgresWatchProgressRepository();
  }

  throw new Error(
    "Watch progress storage misconfiguration: DATABASE_URL is required outside test environments. Set DATABASE_URL, or set WATCH_PROGRESS_STORAGE_DRIVER=memory for local, non-durable work.",
  );
}

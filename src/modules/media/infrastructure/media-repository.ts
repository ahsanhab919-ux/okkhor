import { resolveMediaRepositoryDriver } from "@/src/modules/media/domain/media-config";
import type { MediaRepository } from "@/src/modules/media/domain/media-types";

import { getMemoryMediaRepository, resetMediaStoreForTesting } from "./media-store";
import { getPostgresMediaRepository } from "./postgres-media-repository";

/**
 * Resolves the media metadata repository: `memory` and `postgres` force a driver; `auto` uses
 * memory in tests, postgres when `DATABASE_URL` is present, and memory otherwise.
 */
export function getMediaRepository(): MediaRepository {
  const driver = resolveMediaRepositoryDriver();

  if (driver === "memory") {
    return getMemoryMediaRepository();
  }

  if (driver === "postgres") {
    return getPostgresMediaRepository();
  }

  if (process.env.NODE_ENV === "test") {
    return getMemoryMediaRepository();
  }

  if (process.env.DATABASE_URL) {
    return getPostgresMediaRepository();
  }

  return getMemoryMediaRepository();
}

export function resetMediaRepositoryForTesting() {
  resetMediaStoreForTesting();
}

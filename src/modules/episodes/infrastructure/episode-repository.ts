import type { EpisodeRepository } from "@/src/modules/episodes/domain/episode-types";
import { getMemoryEpisodeRepository } from "@/src/modules/episodes/infrastructure/episode-store";
import { getPostgresEpisodeRepository } from "@/src/modules/episodes/infrastructure/postgres-episode-repository";

type EpisodeStorageDriver = "auto" | "memory" | "postgres";

function getEpisodeStorageDriver(): EpisodeStorageDriver {
  const driver = process.env.EPISODE_STORAGE_DRIVER;

  if (driver === "memory" || driver === "postgres") {
    return driver;
  }

  return "auto";
}

/**
 * Chooses the episode repository (`ADR-001` — the module owns its own storage selector, mirroring
 * the content module). Tests read the in-memory store; a configured deployment reads PostgreSQL.
 */
export function getEpisodeRepository(): EpisodeRepository {
  const driver = getEpisodeStorageDriver();

  if (driver === "memory") {
    return getMemoryEpisodeRepository();
  }

  if (driver === "postgres") {
    return getPostgresEpisodeRepository();
  }

  if (process.env.NODE_ENV === "test" || process.env.NEXT_PHASE === "phase-production-build") {
    return getMemoryEpisodeRepository();
  }

  if (process.env.DATABASE_URL) {
    return getPostgresEpisodeRepository();
  }

  throw new Error(
    "Episode storage misconfiguration: DATABASE_URL is required outside test environments. Set DATABASE_URL, or set EPISODE_STORAGE_DRIVER=memory for local, non-durable work.",
  );
}

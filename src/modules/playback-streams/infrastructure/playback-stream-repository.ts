import type { PlaybackStreamRepository } from "@/src/modules/playback-streams/domain/playback-stream-types";
import { getMemoryPlaybackStreamRepository } from "@/src/modules/playback-streams/infrastructure/playback-stream-store";
import { getPostgresPlaybackStreamRepository } from "@/src/modules/playback-streams/infrastructure/postgres-playback-stream-repository";

type PlaybackStreamStorageDriver = "auto" | "memory" | "postgres";

function getDriver(): PlaybackStreamStorageDriver {
  const driver = process.env.PLAYBACK_STREAM_STORAGE_DRIVER;

  if (driver === "memory" || driver === "postgres") {
    return driver;
  }

  return "auto";
}

export function getPlaybackStreamRepository(): PlaybackStreamRepository {
  const driver = getDriver();

  if (driver === "memory") {
    return getMemoryPlaybackStreamRepository();
  }

  if (driver === "postgres") {
    return getPostgresPlaybackStreamRepository();
  }

  if (process.env.NODE_ENV === "test" || process.env.NEXT_PHASE === "phase-production-build") {
    return getMemoryPlaybackStreamRepository();
  }

  if (process.env.DATABASE_URL) {
    return getPostgresPlaybackStreamRepository();
  }

  throw new Error(
    "Playback stream storage misconfiguration: DATABASE_URL is required outside test environments. Set DATABASE_URL, or set PLAYBACK_STREAM_STORAGE_DRIVER=memory for local, non-durable work.",
  );
}

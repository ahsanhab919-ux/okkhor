import { resolveVideoRepositoryDriver } from "@/src/modules/video/domain/video-config";
import type { VideoRepository } from "@/src/modules/video/domain/video-types";
import { getMemoryVideoRepository } from "@/src/modules/video/infrastructure/video-store";
import { getPostgresVideoRepository } from "@/src/modules/video/infrastructure/postgres-video-repository";

export function getVideoRepository(): VideoRepository {
  const driver = resolveVideoRepositoryDriver();

  if (driver === "memory") {
    return getMemoryVideoRepository();
  }

  if (driver === "postgres") {
    return getPostgresVideoRepository();
  }

  if (process.env.NODE_ENV === "test" || process.env.NEXT_PHASE === "phase-production-build") {
    return getMemoryVideoRepository();
  }

  if (process.env.DATABASE_URL) {
    return getPostgresVideoRepository();
  }

  throw new Error(
    "Video storage misconfiguration: DATABASE_URL is required outside test environments. Set DATABASE_URL, or set VIDEO_STORAGE_DRIVER=memory for local, non-durable work.",
  );
}

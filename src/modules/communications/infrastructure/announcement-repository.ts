import { resolveCommunicationsRepositoryDriver } from "@/src/modules/communications/domain/announcement-config";
import type { AnnouncementRepository } from "@/src/modules/communications/domain/announcement-types";
import { getMemoryAnnouncementRepository } from "@/src/modules/communications/infrastructure/announcement-store";
import { getPostgresAnnouncementRepository } from "@/src/modules/communications/infrastructure/postgres-announcement-repository";

export function getAnnouncementRepository(): AnnouncementRepository {
  const driver = resolveCommunicationsRepositoryDriver();

  if (driver === "memory") {
    return getMemoryAnnouncementRepository();
  }

  if (driver === "postgres") {
    return getPostgresAnnouncementRepository();
  }

  if (process.env.NODE_ENV === "test" || process.env.NEXT_PHASE === "phase-production-build") {
    return getMemoryAnnouncementRepository();
  }

  if (process.env.DATABASE_URL) {
    return getPostgresAnnouncementRepository();
  }

  throw new Error(
    "Communications storage misconfiguration: DATABASE_URL is required outside test environments. Set DATABASE_URL, or set COMMUNICATIONS_STORAGE_DRIVER=memory for local, non-durable work.",
  );
}

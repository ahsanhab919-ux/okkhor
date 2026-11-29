import type { AnnouncementStatus } from "@/src/modules/communications/domain/announcement-types";

export type CommunicationsStorageDriver = "auto" | "memory" | "postgres";

/** The status a newly composed announcement starts in; publishing is a separate, explicit action. */
export const DEFAULT_ANNOUNCEMENT_STATUS: AnnouncementStatus = "draft";

/** The communications/storage layer selection (`auto | memory | postgres`), read once in `infrastructure`. */
export function resolveCommunicationsRepositoryDriver(): CommunicationsStorageDriver {
  const driver = process.env.COMMUNICATIONS_STORAGE_DRIVER;

  if (driver === "memory" || driver === "postgres") {
    return driver;
  }

  return "auto";
}

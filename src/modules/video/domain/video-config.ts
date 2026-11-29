import type { VideoStatus } from "@/src/modules/video/domain/video-types";

export type VideoStorageDriver = "auto" | "memory" | "postgres";

/** The status a newly composed production starts in; an administrator advances it as each stage completes. */
export const DEFAULT_VIDEO_STATUS: VideoStatus = "queued";

/** The video/storage layer selection (`auto | memory | postgres`), read once in `infrastructure`. */
export function resolveVideoRepositoryDriver(): VideoStorageDriver {
  const driver = process.env.VIDEO_STORAGE_DRIVER;

  if (driver === "memory" || driver === "postgres") {
    return driver;
  }

  return "auto";
}

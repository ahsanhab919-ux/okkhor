import type { FeedbackCategory } from "@/src/modules/feedback/domain/feedback-types";

export type FeedbackStorageDriver = "auto" | "memory" | "postgres";

/** The category the Stitch select pre-selects when the member does not choose one. */
export const DEFAULT_FEEDBACK_CATEGORY: FeedbackCategory = "general";

/** The feedback/storage layer selection (`auto | memory | postgres`), read once in `infrastructure`. */
export function resolveFeedbackRepositoryDriver(): FeedbackStorageDriver {
  const driver = process.env.FEEDBACK_STORAGE_DRIVER;

  if (driver === "memory" || driver === "postgres") {
    return driver;
  }

  return "auto";
}

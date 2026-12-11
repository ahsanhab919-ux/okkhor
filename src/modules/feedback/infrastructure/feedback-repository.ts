import { resolveFeedbackRepositoryDriver } from "@/src/modules/feedback/domain/feedback-config";
import type { FeedbackRepository } from "@/src/modules/feedback/domain/feedback-types";
import { getMemoryFeedbackRepository } from "@/src/modules/feedback/infrastructure/feedback-store";
import { getPostgresFeedbackRepository } from "@/src/modules/feedback/infrastructure/postgres-feedback-repository";

export function getFeedbackRepository(): FeedbackRepository {
  const driver = resolveFeedbackRepositoryDriver();

  if (driver === "memory") {
    return getMemoryFeedbackRepository();
  }

  if (driver === "postgres") {
    return getPostgresFeedbackRepository();
  }

  if (process.env.NODE_ENV === "test" || process.env.NEXT_PHASE === "phase-production-build") {
    return getMemoryFeedbackRepository();
  }

  if (process.env.DATABASE_URL) {
    return getPostgresFeedbackRepository();
  }

  throw new Error(
    "Feedback storage misconfiguration: DATABASE_URL is required outside test environments. Set DATABASE_URL, or set FEEDBACK_STORAGE_DRIVER=memory for local, non-durable work.",
  );
}

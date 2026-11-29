import type { FeedbackRepository, FeedbackStore } from "@/src/modules/feedback/domain/feedback-types";

declare global {
  var __okkhorFeedbackStore: FeedbackStore | undefined;
  var __okkhorMemoryFeedbackRepository: FeedbackRepository | undefined;
}

function createStore(): FeedbackStore {
  return {
    submissions: [],
  };
}

function createMemoryFeedbackRepository(): FeedbackRepository {
  return {
    async createSubmission(submission) {
      getFeedbackStore().submissions.push(submission);

      return submission;
    },
  };
}

export function getFeedbackStore(): FeedbackStore {
  if (!globalThis.__okkhorFeedbackStore) {
    globalThis.__okkhorFeedbackStore = createStore();
  }

  return globalThis.__okkhorFeedbackStore;
}

export function getMemoryFeedbackRepository(): FeedbackRepository {
  if (!globalThis.__okkhorMemoryFeedbackRepository) {
    globalThis.__okkhorMemoryFeedbackRepository = createMemoryFeedbackRepository();
  }

  return globalThis.__okkhorMemoryFeedbackRepository;
}

export function resetFeedbackStoreForTesting() {
  globalThis.__okkhorFeedbackStore = createStore();
  globalThis.__okkhorMemoryFeedbackRepository = createMemoryFeedbackRepository();
}

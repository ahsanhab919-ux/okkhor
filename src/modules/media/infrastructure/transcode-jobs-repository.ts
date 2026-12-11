import { resolveMediaRepositoryDriver } from "@/src/modules/media/domain/media-config";
import {
  TRANSCODE_MAX_ATTEMPTS,
  type TranscodeJob,
  type TranscodeJobsRepository,
} from "@/src/modules/media/domain/transcode-types";

import { getPostgresTranscodeJobsRepository } from "./postgres-transcode-jobs-repository";

declare global {
  var __okkhorTranscodeJobsStore: Map<string, TranscodeJob> | undefined;
  var __okkhorMemoryTranscodeJobsRepository: TranscodeJobsRepository | undefined;
}

/** A `queued` or `running` job is live; `succeeded` and `failed` are terminal. */
function isLive(job: TranscodeJob): boolean {
  return job.status === "queued" || job.status === "running";
}

/** Least-attempted first, then oldest: a retried job yields to fresh work. */
function compareJobs(left: TranscodeJob, right: TranscodeJob): number {
  if (left.attempts !== right.attempts) {
    return left.attempts - right.attempts;
  }

  if (left.createdAt !== right.createdAt) {
    return left.createdAt < right.createdAt ? -1 : 1;
  }

  if (left.id === right.id) {
    return 0;
  }

  return left.id < right.id ? -1 : 1;
}

function createMemoryTranscodeJobsRepository(): TranscodeJobsRepository {
  return {
    async enqueueJob(job) {
      const store = getTranscodeJobsStore();
      const live = Array.from(store.values()).find(
        (candidate) => candidate.assetId === job.assetId && isLive(candidate),
      );

      if (live) {
        return;
      }

      store.set(job.id, job);
    },
    async claimNextQueued(now) {
      const store = getTranscodeJobsStore();
      const queued = Array.from(store.values())
        .filter((job) => job.status === "queued")
        .sort(compareJobs)[0];

      if (!queued) {
        return undefined;
      }

      const claimed: TranscodeJob = { ...queued, status: "running", startedAt: now, updatedAt: now };
      store.set(claimed.id, claimed);

      return claimed;
    },
    async markSucceeded(jobId, now) {
      const store = getTranscodeJobsStore();
      const job = store.get(jobId);

      if (!job) {
        return;
      }

      store.set(jobId, { ...job, status: "succeeded", error: undefined, completedAt: now, updatedAt: now });
    },
    async markFailed(jobId, error, now) {
      const store = getTranscodeJobsStore();
      const job = store.get(jobId);

      if (!job) {
        return;
      }

      const attempts = job.attempts + 1;
      const terminal = attempts >= TRANSCODE_MAX_ATTEMPTS;

      store.set(jobId, {
        ...job,
        attempts,
        status: terminal ? "failed" : "queued",
        error,
        startedAt: terminal ? job.startedAt : undefined,
        completedAt: terminal ? now : undefined,
        updatedAt: now,
      });
    },
    async reclaimExpired(now, staleBefore) {
      const store = getTranscodeJobsStore();
      let reclaimed = 0;

      for (const job of Array.from(store.values())) {
        if (job.status !== "running" || !job.startedAt || job.startedAt >= staleBefore) {
          continue;
        }

        const attempts = job.attempts + 1;
        const terminal = attempts >= TRANSCODE_MAX_ATTEMPTS;

        store.set(job.id, {
          ...job,
          attempts,
          status: terminal ? "failed" : "queued",
          error: "Transcode worker lease expired.",
          startedAt: terminal ? job.startedAt : undefined,
          completedAt: terminal ? now : undefined,
          updatedAt: now,
        });
        reclaimed += 1;
      }

      return reclaimed;
    },
    async getJobById(jobId) {
      return getTranscodeJobsStore().get(jobId);
    },
    async findLiveJobByAssetId(assetId) {
      return Array.from(getTranscodeJobsStore().values()).find(
        (job) => job.assetId === assetId && isLive(job),
      );
    },
  };
}

function getTranscodeJobsStore(): Map<string, TranscodeJob> {
  if (!globalThis.__okkhorTranscodeJobsStore) {
    globalThis.__okkhorTranscodeJobsStore = new Map();
  }

  return globalThis.__okkhorTranscodeJobsStore;
}

export function getMemoryTranscodeJobsRepository(): TranscodeJobsRepository {
  if (!globalThis.__okkhorMemoryTranscodeJobsRepository) {
    globalThis.__okkhorMemoryTranscodeJobsRepository = createMemoryTranscodeJobsRepository();
  }

  return globalThis.__okkhorMemoryTranscodeJobsRepository;
}

/**
 * Resolves the transcode-queue repository, reusing the media driver selector
 * (`MEDIA_STORAGE_DRIVER`): `memory` and `postgres` force a driver; `auto` uses memory in tests,
 * postgres when `DATABASE_URL` is present, and memory otherwise.
 */
export function getTranscodeJobsRepository(): TranscodeJobsRepository {
  const driver = resolveMediaRepositoryDriver();

  if (driver === "memory") {
    return getMemoryTranscodeJobsRepository();
  }

  if (driver === "postgres") {
    return getPostgresTranscodeJobsRepository();
  }

  if (process.env.NODE_ENV === "test" || process.env.NEXT_PHASE === "phase-production-build") {
    return getMemoryTranscodeJobsRepository();
  }

  if (process.env.DATABASE_URL) {
    return getPostgresTranscodeJobsRepository();
  }

  throw new Error(
    "Transcode storage misconfiguration: DATABASE_URL is required outside tests unless MEDIA_STORAGE_DRIVER=memory is explicitly set.",
  );
}

export function resetTranscodeJobsStoreForTesting() {
  globalThis.__okkhorTranscodeJobsStore = new Map();
  globalThis.__okkhorMemoryTranscodeJobsRepository = createMemoryTranscodeJobsRepository();
}

import { TRANSCODE_MAX_ATTEMPTS, type TranscodeJob } from "@/src/modules/media/domain/transcode-types";
import {
  getTranscodeJobsRepository,
  resetTranscodeJobsStoreForTesting,
} from "@/src/modules/media/infrastructure/transcode-jobs-repository";

function queuedJob(overrides: Partial<TranscodeJob> = {}): TranscodeJob {
  const now = "2026-01-01T00:00:00.000Z";

  return {
    id: "job-1",
    assetId: "asset-1",
    sourceKey: "media/batch-1/asset-1/source.mp4",
    outputPrefix: "media/batch-1/asset-1/hls",
    status: "queued",
    attempts: 0,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe("transcode jobs repository (memory)", () => {
  beforeEach(() => {
    resetTranscodeJobsStoreForTesting();
  });

  it("claims the least-attempted oldest queued job and flips it to running", async () => {
    const repository = getTranscodeJobsRepository();
    await repository.enqueueJob(queuedJob({ id: "job-early", createdAt: "2026-01-01T00:00:00.000Z" }));
    await repository.enqueueJob(
      queuedJob({ id: "job-late", assetId: "asset-2", createdAt: "2026-01-02T00:00:00.000Z" }),
    );

    const claimed = await repository.claimNextQueued("2026-01-03T00:00:00.000Z");

    expect(claimed?.id).toBe("job-early");
    expect(claimed?.status).toBe("running");
    expect(claimed?.startedAt).toBe("2026-01-03T00:00:00.000Z");
  });

  it("returns undefined when nothing is queued", async () => {
    const repository = getTranscodeJobsRepository();

    expect(await repository.claimNextQueued("2026-01-03T00:00:00.000Z")).toBeUndefined();
  });

  it("does not hand the same job to a second worker", async () => {
    const repository = getTranscodeJobsRepository();
    await repository.enqueueJob(queuedJob());

    expect(await repository.claimNextQueued("2026-01-03T00:00:00.000Z")).toBeDefined();
    expect(await repository.claimNextQueued("2026-01-03T00:00:00.000Z")).toBeUndefined();
  });

  it("reuses a live job for the same asset instead of enqueuing a duplicate", async () => {
    const repository = getTranscodeJobsRepository();
    await repository.enqueueJob(queuedJob({ id: "job-1" }));
    await repository.enqueueJob(queuedJob({ id: "job-2" }));

    const live = await repository.findLiveJobByAssetId("asset-1");

    expect(live?.id).toBe("job-1");
    expect(await repository.getJobById("job-2")).toBeUndefined();
  });

  it("requeues a failed attempt to the back, then marks it failed at the ceiling", async () => {
    const repository = getTranscodeJobsRepository();
    await repository.enqueueJob(queuedJob({ id: "job-1" }));
    await repository.enqueueJob(
      queuedJob({ id: "job-2", assetId: "asset-2", createdAt: "2026-01-01T00:00:01.000Z" }),
    );

    await repository.claimNextQueued("2026-01-03T00:00:00.000Z");
    await repository.markFailed("job-1", "boom", "2026-01-03T00:00:00.000Z");

    // A retried job sorts behind a fresh one, so the queue is never head-of-line blocked.
    expect((await repository.claimNextQueued("2026-01-03T00:00:00.000Z"))?.id).toBe("job-2");

    for (let attempt = 2; attempt <= TRANSCODE_MAX_ATTEMPTS; attempt += 1) {
      await repository.markFailed("job-1", `boom ${attempt}`, "2026-01-03T00:00:00.000Z");
    }

    expect((await repository.getJobById("job-1"))?.status).toBe("failed");
    expect((await repository.getJobById("job-1"))?.attempts).toBe(TRANSCODE_MAX_ATTEMPTS);
  });

  it("reclaims a running job whose lease expired and requeues it with the attempt counted", async () => {
    const repository = getTranscodeJobsRepository();
    await repository.enqueueJob(queuedJob());
    await repository.claimNextQueued("2026-01-01T00:00:00.000Z");

    const reclaimed = await repository.reclaimExpired("2026-01-01T02:00:00.000Z", "2026-01-01T01:00:00.000Z");

    expect(reclaimed).toBe(1);

    const job = await repository.getJobById("job-1");

    expect(job?.status).toBe("queued");
    expect(job?.attempts).toBe(1);
    expect(job?.startedAt).toBeUndefined();
    expect(job?.error).toBe("Transcode worker lease expired.");
  });

  it("leaves a running job alone while its claim is still within the lease", async () => {
    const repository = getTranscodeJobsRepository();
    await repository.enqueueJob(queuedJob());
    await repository.claimNextQueued("2026-01-01T01:30:00.000Z");

    const reclaimed = await repository.reclaimExpired("2026-01-01T02:00:00.000Z", "2026-01-01T01:00:00.000Z");

    expect(reclaimed).toBe(0);
    expect((await repository.getJobById("job-1"))?.status).toBe("running");
  });

  it("fails a stranded job at the attempt ceiling instead of requeuing forever", async () => {
    const repository = getTranscodeJobsRepository();
    await repository.enqueueJob(queuedJob({ attempts: TRANSCODE_MAX_ATTEMPTS - 1 }));
    await repository.claimNextQueued("2026-01-01T00:00:00.000Z");

    await repository.reclaimExpired("2026-01-01T02:00:00.000Z", "2026-01-01T01:00:00.000Z");

    const job = await repository.getJobById("job-1");

    expect(job?.status).toBe("failed");
    expect(job?.attempts).toBe(TRANSCODE_MAX_ATTEMPTS);
  });
});

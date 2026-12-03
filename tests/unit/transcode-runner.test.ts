import {
  buildTranscodeOutputKey,
  cacheControlForHlsObject,
  computeLadderVersionToken,
  runTranscodeQueue,
} from "@/app/scheduler/transcode-runner";
import { completeAssetUpload, createBatch } from "@/src/modules/media/application/media-service";
import type { MediaActor } from "@/src/modules/media/domain/media-types";
import type { TranscodeJob } from "@/src/modules/media/domain/transcode-types";
import { getMemoryObjectStore } from "@/src/modules/media/infrastructure/memory-object-store";
import { resetObjectStoreForTesting } from "@/src/modules/media/infrastructure/object-store";
import { resetMediaRepositoryForTesting } from "@/src/modules/media/infrastructure/media-repository";
import {
  getTranscodeJobsRepository,
  resetTranscodeJobsStoreForTesting,
} from "@/src/modules/media/infrastructure/transcode-jobs-repository";

const ADMIN: MediaActor = { id: "admin-1", roles: ["admin"] };

function queuedJob(overrides: Partial<TranscodeJob> = {}): TranscodeJob {
  return {
    id: "job-1",
    assetId: "asset-1",
    sourceKey: "media/batch-1/asset-1/source.mp4",
    outputPrefix: "media/batch-1/asset-1/hls",
    status: "queued",
    attempts: 0,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("runTranscodeQueue", () => {
  beforeEach(() => {
    resetObjectStoreForTesting();
    resetMediaRepositoryForTesting();
    resetTranscodeJobsStoreForTesting();
  });

  it("claims a queued job, uploads the outputs, and marks it succeeded", async () => {
    const repository = getTranscodeJobsRepository();
    await repository.enqueueJob(queuedJob());

    const completed = await runTranscodeQueue(new Date("2026-01-01T00:00:00.000Z"), {
      execute: async (job) => [
        {
          key: `${job.outputPrefix}/master.m3u8`,
          bytes: new TextEncoder().encode("#EXTM3U"),
          contentType: "application/vnd.apple.mpegurl",
        },
      ],
    });

    expect(completed).toBe(1);
    expect((await repository.getJobById("job-1"))?.status).toBe("succeeded");
    expect(await getMemoryObjectStore().getObject("media/batch-1/asset-1/hls/master.m3u8")).toBeDefined();
  });

  it("contains a failing job, records the attempt, and keeps draining", async () => {
    const repository = getTranscodeJobsRepository();
    await repository.enqueueJob(queuedJob({ id: "job-1" }));
    await repository.enqueueJob(
      queuedJob({ id: "job-2", assetId: "asset-2", createdAt: "2026-01-01T00:00:01.000Z" }),
    );

    const completed = await runTranscodeQueue(new Date("2026-01-01T00:00:00.000Z"), {
      execute: async (job) => {
        if (job.id === "job-1") {
          throw new Error("ffmpeg exited with code 1");
        }

        return [];
      },
      batchSize: 2,
    });

    expect(completed).toBe(1);
    expect((await repository.getJobById("job-1"))?.attempts).toBe(1);
    expect((await repository.getJobById("job-2"))?.status).toBe("succeeded");
  });

  it("does nothing when the queue is empty", async () => {
    expect(await runTranscodeQueue(new Date(), { execute: async () => [] })).toBe(0);
  });

  it("enqueues a ladder when a video asset finishes uploading", async () => {
    const created = await createBatch(ADMIN, {
      files: [{ filename: "talk.mp4", contentType: "video/mp4", sizeBytes: 1024 }],
    });
    const asset = created.assets[0];
    getMemoryObjectStore().simulateUpload(asset.objectKey, 1024);

    await completeAssetUpload(ADMIN, asset.id);

    const job = await getTranscodeJobsRepository().findLiveJobByAssetId(asset.id);

    expect(job?.status).toBe("queued");
    expect(job?.sourceKey).toBe(asset.objectKey);
    expect(job?.outputPrefix.endsWith("/hls")).toBe(true);
  });

  it("normalizes Windows backslashes in a versioned relative ffmpeg output path", () => {
    expect(
      buildTranscodeOutputKey("media/batch-1/asset-1/hls", "l1-abc123def456", "0\\segment_000.ts"),
    ).toBe("media/batch-1/asset-1/hls/l1-abc123def456/0/segment_000.ts");
  });

  it("content-addresses the ladder so two sources never collide on an output key", () => {
    const a = buildTranscodeOutputKey(
      "media/batch-1/asset-1/hls",
      computeLadderVersionToken(new TextEncoder().encode("source-a")),
      "0/segment_000.ts",
    );
    const b = buildTranscodeOutputKey(
      "media/batch-1/asset-1/hls",
      computeLadderVersionToken(new TextEncoder().encode("source-b")),
      "0/segment_000.ts",
    );

    expect(a).not.toBe(b);
  });

  it("gives the same source a stable token so an idempotent re-run shares keys", () => {
    const bytes = new TextEncoder().encode("source-a");

    expect(computeLadderVersionToken(bytes)).toBe(computeLadderVersionToken(bytes));
  });

  it("assigns immutable Cache-Control to HLS segments and no-store to playlists", () => {
    expect(cacheControlForHlsObject(".ts")).toBe("public, max-age=31536000, immutable");
    expect(cacheControlForHlsObject(".m4s")).toBe("public, max-age=31536000, immutable");
    expect(cacheControlForHlsObject(".m3u8")).toBe("private, no-store");
  });
});

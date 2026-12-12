import { vi } from "vitest";

import type { AccessClaims, MemberRole, UserRole } from "@/src/modules/identity/domain/auth-types";
import {
  MAX_MEDIA_BATCH_PAGE_SIZE,
  completeAssetUpload,
  createBatch,
  discardBatch,
  getBatchDetail,
  listBatches,
  publishBatch,
  reissueAssetUpload,
  updateAssetMapping,
} from "@/src/modules/media/application/media-service";
import {
  resolveMediaMaxUploadBytes,
  resolveMediaObjectDriver,
  resolveMediaRepositoryDriver,
  resolveMediaUploadUrlTtlSeconds,
  resolveR2Config,
} from "@/src/modules/media/domain/media-config";
import { MediaError } from "@/src/modules/media/domain/media-errors";
import { createBatchSchema, updateAssetSchema } from "@/src/modules/media/domain/media-schemas";
import {
  buildObjectKey,
  classifyContentType,
  countUploadedAssets,
  isBatchPublishable,
} from "@/src/modules/media/domain/media-state";
import type { MediaActor, MediaAsset } from "@/src/modules/media/domain/media-types";
import { getMemoryObjectStore } from "@/src/modules/media/infrastructure/memory-object-store";
import { getMediaRepository, resetMediaRepositoryForTesting } from "@/src/modules/media/infrastructure/media-repository";
import { getObjectStore, resetObjectStoreForTesting } from "@/src/modules/media/infrastructure/object-store";
import { presignS3Url } from "@/src/modules/media/infrastructure/sigv4";
import {
  getTranscodeJobsRepository,
  resetTranscodeJobsStoreForTesting,
} from "@/src/modules/media/infrastructure/transcode-jobs-repository";

function claimsFor(sub: string, roles: UserRole[], scopes: string[] = []): AccessClaims {
  const memberRoles = roles.filter((role) => role !== "admin" && role !== "super_admin") as MemberRole[];
  const staffTier = roles.includes("super_admin") ? "owner" : "admin";

  return roles.includes("admin") || roles.includes("super_admin")
    ? { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "staff", staffTier, scopes, type: "access" }
    : { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "member", roles: memberRoles, type: "access" };
}

const admin: MediaActor = { id: "user-admin", roles: ["admin"], claims: claimsFor("user-admin", ["admin"], ["media-manager"]) };
const learner: MediaActor = { id: "user-learner", roles: ["learner"], claims: claimsFor("user-learner", ["learner"]) };

function asset(overrides: Partial<MediaAsset>): MediaAsset {
  return {
    id: "asset-1",
    batchId: "batch-1",
    filename: "clip.mp4",
    contentType: "video/mp4",
    sizeBytes: 1024,
    objectKey: "media/batch-1/asset-1/clip.mp4",
    kind: "video",
    tags: [],
    status: "pending",
    createdAt: "2026-11-29T00:00:00.000Z",
    ...overrides,
  };
}

/** Creates a batch and returns it together with its first asset. */
async function seedBatch(files = [{ filename: "clip.mp4", contentType: "video/mp4", sizeBytes: 1024 }]) {
  const result = await createBatch(admin, { files });

  return result;
}

describe("media domain state", () => {
  it("classifies an asset from its MIME type", () => {
    expect(classifyContentType("video/mp4", "clip")).toBe("video");
    expect(classifyContentType("image/png", "logo")).toBe("image");
    expect(classifyContentType("application/pdf", "paper")).toBe("document");
    expect(classifyContentType("application/zip", "bundle")).toBe("archive");
  });

  it("falls back to the filename extension when the MIME type is generic", () => {
    expect(classifyContentType("application/octet-stream", "clip.mov")).toBe("video");
    expect(classifyContentType("application/octet-stream", "scan.jpeg")).toBe("image");
    expect(classifyContentType("application/octet-stream", "notes.md")).toBe("document");
    expect(classifyContentType("application/octet-stream", "archive.7z")).toBe("archive");
    expect(classifyContentType("application/octet-stream", "unknown.xyz")).toBe("other");
  });

  it("counts only uploaded assets", () => {
    expect(
      countUploadedAssets([asset({ status: "uploaded" }), asset({ status: "pending" }), asset({ status: "failed" })]),
    ).toBe(1);
  });

  it("is publishable only with at least one fully-uploaded asset set", () => {
    expect(isBatchPublishable([])).toBe(false);
    expect(isBatchPublishable([asset({ status: "pending" })])).toBe(false);
    expect(isBatchPublishable([asset({ status: "uploaded" }), asset({ status: "uploaded" })])).toBe(true);
  });

  it("builds a collision-free, sanitized object key", () => {
    expect(buildObjectKey("b1", "a1", "Field notes (final).pdf")).toBe("media/b1/a1/Field-notes-final-.pdf");
    expect(buildObjectKey("b1", "a1", "***")).toBe("media/b1/a1/file");
  });
});

describe("media schemas", () => {
  it("requires at least one file and a well-formed file", () => {
    expect(createBatchSchema.safeParse({ files: [] }).success).toBe(false);
    expect(createBatchSchema.safeParse({ files: [{ filename: "", contentType: "video/mp4", sizeBytes: 1 }] }).success).toBe(
      false,
    );
    expect(
      createBatchSchema.safeParse({ files: [{ filename: "a.mp4", contentType: "video/mp4", sizeBytes: -1 }] }).success,
    ).toBe(false);
    expect(
      createBatchSchema.safeParse({ files: [{ filename: "a.mp4", contentType: "video/mp4", sizeBytes: 10 }] }).success,
    ).toBe(true);
  });

  it("bounds each file's declared size", () => {
    const payload = (sizeBytes: number) => ({
      files: [{ filename: "a.mp4", contentType: "video/mp4", sizeBytes }],
    });

    expect(createBatchSchema.safeParse(payload(1_099_511_627_776)).success).toBe(true);
    expect(createBatchSchema.safeParse(payload(1_099_511_627_777)).success).toBe(false);
    expect(createBatchSchema.safeParse(payload(1_000_000_000_000_000_000)).success).toBe(false);
  });

  it("rejects a batch of more than 200 files", () => {
    const files = Array.from({ length: 201 }, (_, index) => ({
      filename: `f${index}.mp4`,
      contentType: "video/mp4",
      sizeBytes: 10,
    }));

    expect(createBatchSchema.safeParse({ files }).success).toBe(false);
  });

  it("requires a mapping edit to change a kind, tags, or both", () => {
    expect(updateAssetSchema.safeParse({}).success).toBe(false);
    expect(updateAssetSchema.safeParse({ kind: "video" }).success).toBe(true);
    expect(updateAssetSchema.safeParse({ tags: ["archaeology"] }).success).toBe(true);
    expect(updateAssetSchema.safeParse({ kind: "not-a-kind" }).success).toBe(false);
  });

  it("caps each tag at 50 characters", () => {
    expect(updateAssetSchema.safeParse({ tags: ["x".repeat(50)] }).success).toBe(true);
    expect(updateAssetSchema.safeParse({ tags: ["x".repeat(51)] }).success).toBe(false);
  });
});

describe("media configuration", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("resolves the repository driver, defaulting to auto", () => {
    expect(resolveMediaRepositoryDriver()).toBe("auto");
    vi.stubEnv("MEDIA_STORAGE_DRIVER", "postgres");
    expect(resolveMediaRepositoryDriver()).toBe("postgres");
    vi.stubEnv("MEDIA_STORAGE_DRIVER", "memory");
    expect(resolveMediaRepositoryDriver()).toBe("memory");
    vi.stubEnv("MEDIA_STORAGE_DRIVER", "junk");
    expect(resolveMediaRepositoryDriver()).toBe("auto");
  });

  it("resolves the object driver, defaulting to auto", () => {
    expect(resolveMediaObjectDriver()).toBe("auto");
    vi.stubEnv("MEDIA_OBJECT_DRIVER", "r2");
    expect(resolveMediaObjectDriver()).toBe("r2");
    vi.stubEnv("MEDIA_OBJECT_DRIVER", "memory");
    expect(resolveMediaObjectDriver()).toBe("memory");
  });

  it("uses the documented ingestion defaults and honours overrides", () => {
    vi.stubEnv("MEDIA_MAX_UPLOAD_BYTES", "");
    vi.stubEnv("MEDIA_UPLOAD_URL_TTL_SECONDS", "");
    expect(resolveMediaMaxUploadBytes()).toBe(2_147_483_648);
    expect(resolveMediaUploadUrlTtlSeconds()).toBe(900);

    vi.stubEnv("MEDIA_MAX_UPLOAD_BYTES", "1024");
    vi.stubEnv("MEDIA_UPLOAD_URL_TTL_SECONDS", "60");
    expect(resolveMediaMaxUploadBytes()).toBe(1024);
    expect(resolveMediaUploadUrlTtlSeconds()).toBe(60);
  });

  it("resolves R2 configuration only when complete, trimming a trailing slash", () => {
    vi.stubEnv("R2_ACCOUNT_ID", "");
    vi.stubEnv("R2_ACCESS_KEY_ID", "");
    vi.stubEnv("R2_SECRET_ACCESS_KEY", "");
    vi.stubEnv("R2_BUCKET", "");
    expect(resolveR2Config()).toBeUndefined();

    vi.stubEnv("R2_ACCOUNT_ID", "acct");
    vi.stubEnv("R2_ACCESS_KEY_ID", "key");
    vi.stubEnv("R2_SECRET_ACCESS_KEY", "secret");
    vi.stubEnv("R2_BUCKET", "media");
    vi.stubEnv("R2_PUBLIC_BASE_URL", "https://cdn.example.com/");
    expect(resolveR2Config()).toEqual({
      accountId: "acct",
      accessKeyId: "key",
      secretAccessKey: "secret",
      bucket: "media",
      publicBaseUrl: "https://cdn.example.com",
    });
  });
});

describe("media driver selection", () => {
  beforeEach(() => {
    resetMediaRepositoryForTesting();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("uses the memory object store and repository under test", async () => {
    const store = getObjectStore();

    expect(typeof (store as ReturnType<typeof getMemoryObjectStore>).simulateUpload).toBe("function");
    expect(store.publicUrl("media/batch-1/asset-1/clip.mp4")).toBeUndefined();
    expect(await getMediaRepository().listBatches(20)).toEqual([]);
  });

  it("fails fast when R2 is forced without configuration", () => {
    vi.stubEnv("MEDIA_OBJECT_DRIVER", "r2");
    vi.stubEnv("R2_ACCOUNT_ID", "");
    vi.stubEnv("R2_ACCESS_KEY_ID", "");
    vi.stubEnv("R2_SECRET_ACCESS_KEY", "");
    vi.stubEnv("R2_BUCKET", "");

    expect(() => getObjectStore()).toThrowError(/R2_ACCOUNT_ID/);
  });
});

describe("sigv4 presigning", () => {
  const input = {
    method: "PUT" as const,
    endpoint: "https://acct.r2.cloudflarestorage.com",
    bucket: "media-bucket",
    key: "media/b1/a1/clip.mp4",
    region: "auto",
    accessKeyId: "AKIAEXAMPLE",
    secretAccessKey: "secret-key",
    expiresInSeconds: 900,
    now: new Date("2026-11-29T00:00:00.000Z"),
  };

  it("signs the query string with the standard R2 parameters", () => {
    const url = presignS3Url(input);

    expect(url.startsWith("https://acct.r2.cloudflarestorage.com/media-bucket/media/b1/a1/clip.mp4?")).toBe(true);
    expect(url).toContain("X-Amz-Algorithm=AWS4-HMAC-SHA256");
    expect(url).toContain("X-Amz-Date=20261129T000000Z");
    expect(url).toContain("X-Amz-Expires=900");
    expect(url).toContain("X-Amz-SignedHeaders=host");
    expect(url).toContain("X-Amz-Credential=AKIAEXAMPLE%2F20261129%2Fauto%2Fs3%2Faws4_request");
    expect(url).toMatch(/&X-Amz-Signature=[0-9a-f]{64}$/);
  });

  it("is deterministic for a fixed clock and varies by method", () => {
    expect(presignS3Url(input)).toBe(presignS3Url(input));

    const deleteUrl = presignS3Url({ ...input, method: "DELETE" });

    expect(deleteUrl).not.toBe(presignS3Url(input));
  });

  it("signs content-type and content-disposition when they are supplied", () => {
    const url = presignS3Url({
      ...input,
      contentType: "video/mp4",
      contentDisposition: 'inline; filename="clip.mp4"',
    });

    expect(url).toContain("X-Amz-SignedHeaders=content-disposition%3Bcontent-type%3Bhost");
  });
});

describe("media service", () => {
  beforeEach(() => {
    resetMediaRepositoryForTesting();
    resetObjectStoreForTesting();
    resetTranscodeJobsStoreForTesting();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("rejects media management for a non-administrator", async () => {
    await expect(createBatch(learner, { files: [{ filename: "a.mp4", contentType: "video/mp4", sizeBytes: 1 }] })).rejects.toMatchObject(
      { code: "MEDIA_FORBIDDEN", status: 403 },
    );
  });

  it("creates a draft batch with pending assets and a presigned ticket per file", async () => {
    const result = await createBatch(admin, {
      files: [
        { filename: "clip.mp4", contentType: "video/mp4", sizeBytes: 1024 },
        { filename: "paper.pdf", contentType: "application/pdf", sizeBytes: 2048 },
      ],
    });

    expect(result.batch).toMatchObject({ ownerId: admin.id, status: "draft", label: "Ingestion · 2 files" });
    expect(result.assets.map((entry) => entry.status)).toEqual(["pending", "pending"]);
    expect(result.assets.map((entry) => entry.kind)).toEqual(["video", "document"]);
    expect(result.uploads).toHaveLength(2);
    expect(result.uploads[0]).toMatchObject({ assetId: result.assets[0].id, objectKey: result.assets[0].objectKey });
    expect(result.uploads[0].uploadUrl.startsWith("memory://")).toBe(true);
  });

  it("binds a signature-scoped content disposition onto each upload ticket", async () => {
    const result = await createBatch(admin, {
      files: [
        { filename: "clip.mp4", contentType: "video/mp4", sizeBytes: 1024 },
        { filename: "paper.pdf", contentType: "application/pdf", sizeBytes: 2048 },
      ],
    });

    expect(result.uploads[0].contentDisposition).toBe('inline; filename="clip.mp4"');
    expect(result.uploads[1].contentDisposition).toBe('attachment; filename="paper.pdf"');
  });

  it("refuses a file over the configured ceiling", async () => {
    vi.stubEnv("MEDIA_MAX_UPLOAD_BYTES", "100");

    await expect(
      createBatch(admin, { files: [{ filename: "big.mp4", contentType: "video/mp4", sizeBytes: 101 }] }),
    ).rejects.toMatchObject({ code: "MEDIA_VALIDATION_FAILED", status: 400 });
  });

  it("maps a schema failure to a validation error", async () => {
    await expect(createBatch(admin, { files: [] })).rejects.toMatchObject({
      code: "MEDIA_VALIDATION_FAILED",
      status: 400,
    });
  });

  it("marks an asset uploaded once its object is verified in storage", async () => {
    const { assets } = await seedBatch();
    const target = assets[0];

    getMemoryObjectStore().simulateUpload(target.objectKey, 4096);

    const uploaded = await completeAssetUpload(admin, target.id);

    expect(uploaded.status).toBe("uploaded");
    expect(uploaded.sizeBytes).toBe(4096);
    expect(uploaded.uploadedAt).toBeTypeOf("string");
  });

  it("queues a video's HLS ladder before the asset can read as uploaded", async () => {
    const { assets } = await seedBatch();
    const target = assets[0];

    getMemoryObjectStore().simulateUpload(target.objectKey, 4096);

    const transcodeRepository = getTranscodeJobsRepository();
    const mediaRepository = getMediaRepository();
    const originalEnqueue = transcodeRepository.enqueueJob.bind(transcodeRepository);
    const originalUpdate = mediaRepository.updateAsset.bind(mediaRepository);
    const calls: string[] = [];

    vi.spyOn(transcodeRepository, "enqueueJob").mockImplementation(async (job) => {
      calls.push("enqueue");
      return originalEnqueue(job);
    });
    vi.spyOn(mediaRepository, "updateAsset").mockImplementation(async (uploaded) => {
      calls.push("update");
      return originalUpdate(uploaded);
    });

    await completeAssetUpload(admin, target.id);

    // The ladder is enqueued before the `uploaded` write, so a concurrent publish that reads
    // `uploaded` always finds a live job — the window the audit flagged is closed (`P1`).
    expect(calls).toEqual(["enqueue", "update"]);
    await expect(transcodeRepository.findLiveJobByAssetId(target.id)).resolves.toMatchObject({
      assetId: target.id,
      status: "queued",
    });
  });

  it("does not queue a ladder for a non-video asset", async () => {
    const { assets } = await seedBatch([
      { filename: "paper.pdf", contentType: "application/pdf", sizeBytes: 2048 },
    ]);
    const target = assets[0];

    getMemoryObjectStore().simulateUpload(target.objectKey, 2048);
    await completeAssetUpload(admin, target.id);

    await expect(getTranscodeJobsRepository().findLiveJobByAssetId(target.id)).resolves.toBeUndefined();
  });

  it("marks an asset failed and reports when its object is absent", async () => {
    const { assets } = await seedBatch();

    await expect(completeAssetUpload(admin, assets[0].id)).rejects.toMatchObject({
      code: "MEDIA_OBJECT_MISSING",
      status: 404,
    });

    const detail = await getBatchDetail(admin, assets[0].batchId);

    expect(detail.assets[0].status).toBe("failed");
  });

  it("re-issues an upload ticket for a stalled asset", async () => {
    const { assets } = await seedBatch();

    const ticket = await reissueAssetUpload(admin, assets[0].id);

    expect(ticket).toMatchObject({ assetId: assets[0].id, objectKey: assets[0].objectKey });
  });

  it("updates an asset's mapping and lists batches with counts", async () => {
    const { batch, assets } = await seedBatch();

    const updated = await updateAssetMapping(admin, assets[0].id, { kind: "document", tags: ["archaeology"] });

    expect(updated).toMatchObject({ kind: "document", tags: ["archaeology"] });

    const summaries = await listBatches(admin);

    expect(summaries).toHaveLength(1);
    expect(summaries[0]).toMatchObject({ id: batch.id, assetCount: 1, uploadedCount: 0 });
  });

  it("caps the batch register at the page size", async () => {
    for (let index = 0; index < MAX_MEDIA_BATCH_PAGE_SIZE + 3; index += 1) {
      await createBatch(admin, {
        files: [{ filename: `clip-${index}.mp4`, contentType: "video/mp4", sizeBytes: 1024 }],
      });
    }

    const capped = await listBatches(admin, { limit: 999 });

    expect(capped).toHaveLength(MAX_MEDIA_BATCH_PAGE_SIZE);
  });

  it("refuses to publish until every asset is uploaded", async () => {
    const { batch } = await seedBatch();

    await expect(publishBatch(admin, batch.id, batch.updatedAt)).rejects.toMatchObject({
      code: "MEDIA_UPLOAD_INCOMPLETE",
      status: 409,
    });
  });

  it("publishes a fully-uploaded batch and refuses a stale write", async () => {
    const { batch, assets } = await seedBatch();

    getMemoryObjectStore().simulateUpload(assets[0].objectKey, 4096);
    await completeAssetUpload(admin, assets[0].id);

    const published = await publishBatch(admin, batch.id, batch.updatedAt);

    expect(published.status).toBe("published");
    expect(published.publishedAt).toBeTypeOf("string");

    // A second writer holding the original updatedAt is now out of date.
    await expect(publishBatch(admin, batch.id, batch.updatedAt)).rejects.toMatchObject({
      code: "MEDIA_CONFLICT",
      status: 409,
    });

    // A non-draft batch can no longer be changed.
    await expect(discardBatch(admin, batch.id, published.updatedAt)).rejects.toMatchObject({
      code: "MEDIA_CONFLICT",
      status: 409,
    });
  });

  it("discards a draft batch and removes its objects", async () => {
    const { batch, assets } = await seedBatch();

    getMemoryObjectStore().simulateUpload(assets[0].objectKey, 4096);
    expect(getMemoryObjectStore().has(assets[0].objectKey)).toBe(true);

    const discarded = await discardBatch(admin, batch.id, batch.updatedAt);

    expect(discarded.status).toBe("discarded");
    expect(getMemoryObjectStore().has(assets[0].objectKey)).toBe(false);
  });

  it("cascade-deletes a video asset's transcoded ladder when the batch is discarded", async () => {
    const { batch, assets } = await seedBatch();
    const assetDir = assets[0].objectKey.slice(0, assets[0].objectKey.lastIndexOf("/"));
    const ladderPrefix = `${assetDir}/hls`;

    getMemoryObjectStore().simulateUpload(assets[0].objectKey, 4096);
    await getMemoryObjectStore().putObject(
      `${ladderPrefix}/master.m3u8`,
      new TextEncoder().encode("#EXTM3U"),
      "application/vnd.apple.mpegurl",
    );
    await getMemoryObjectStore().putObject(
      `${ladderPrefix}/0/segment_000.ts`,
      new TextEncoder().encode("ts"),
      "video/mp2t",
    );

    await discardBatch(admin, batch.id, batch.updatedAt);

    expect(getMemoryObjectStore().has(`${ladderPrefix}/master.m3u8`)).toBe(false);
    expect(getMemoryObjectStore().has(`${ladderPrefix}/0/segment_000.ts`)).toBe(false);
    expect(getMemoryObjectStore().has(assets[0].objectKey)).toBe(false);
  });

  it("reports not-found for unknown batches and assets", async () => {
    await expect(getBatchDetail(admin, "missing")).rejects.toMatchObject({
      code: "MEDIA_BATCH_NOT_FOUND",
      status: 404,
    });
    await expect(updateAssetMapping(admin, "missing", { kind: "video" })).rejects.toMatchObject({
      code: "MEDIA_ASSET_NOT_FOUND",
      status: 404,
    });
  });

  it("exposes MediaError codes and statuses", () => {
    expect(new MediaError("nope", "MEDIA_FORBIDDEN", 403)).toMatchObject({ code: "MEDIA_FORBIDDEN", status: 403 });
  });
});

import { randomUUID } from "node:crypto";

import { ZodError } from "zod";

import { canManageMedia, canUploadMedia } from "@/src/modules/media/domain/media-authorization";
import { resolveMediaMaxUploadBytes, resolveMediaUploadUrlTtlSeconds } from "@/src/modules/media/domain/media-config";
import { MediaError } from "@/src/modules/media/domain/media-errors";
import { createBatchSchema, updateAssetSchema } from "@/src/modules/media/domain/media-schemas";
import { buildObjectKey, classifyContentType, contentDispositionFor, isBatchPublishable } from "@/src/modules/media/domain/media-state";
import type {
  CreateBatchInput,
  CreateBatchResult,
  ListBatchesInput,
  MediaActor,
  MediaAsset,
  MediaAssetKind,
  MediaBatch,
  MediaBatchDetail,
  MediaBatchSummary,
  MediaUploadTicket,
  UpdateAssetInput,
} from "@/src/modules/media/domain/media-types";
import { getMediaRepository } from "@/src/modules/media/infrastructure/media-repository";
import { getObjectStore } from "@/src/modules/media/infrastructure/object-store";
import { getTranscodeJobsRepository } from "@/src/modules/media/infrastructure/transcode-jobs-repository";

export const DEFAULT_MEDIA_BATCH_PAGE_SIZE = 20;
export const MAX_MEDIA_BATCH_PAGE_SIZE = 50;

function normalizeBatchLimit(limit?: number): number {
  if (!limit || !Number.isFinite(limit) || limit <= 0) {
    return DEFAULT_MEDIA_BATCH_PAGE_SIZE;
  }

  return Math.min(Math.floor(limit), MAX_MEDIA_BATCH_PAGE_SIZE);
}

function parseMediaSchema<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (error) {
    if (error instanceof ZodError) {
      const detail = error.issues[0]?.message || "Media request failed validation.";
      throw new MediaError(detail, "MEDIA_VALIDATION_FAILED", 400);
    }

    throw error;
  }
}

function assertCanManage(actor: MediaActor) {
  if (!canManageMedia(actor.claims)) {
    throw new MediaError("You do not have permission to manage media ingestion.", "MEDIA_FORBIDDEN", 403);
  }
}

/** A scholar or media-manager may open their own batch (`Creator Studio` native upload). */
function assertCanUpload(actor: MediaActor) {
  if (!canUploadMedia(actor.claims)) {
    throw new MediaError("You do not have permission to upload media.", "MEDIA_FORBIDDEN", 403);
  }
}

/**
 * Resolves authorization for a batch-scoped write. A media-manager reaches any batch; everyone
 * else only reaches the batches they own, so a scholar can drive their own uploads but never touch
 * another author's media.
 */
function assertCanWriteBatch(actor: MediaActor, batch: MediaBatch) {
  if (canManageMedia(actor.claims) || batch.ownerId === actor.id) {
    return;
  }

  throw new MediaError("You can only manage media you uploaded.", "MEDIA_FORBIDDEN", 403);
}

function conflict(message: string) {
  return new MediaError(message, "MEDIA_CONFLICT", 409);
}

async function getBatchOrThrow(batchId: string): Promise<MediaBatch> {
  const batch = await getMediaRepository().getBatchById(batchId);

  if (!batch) {
    throw new MediaError("Media batch was not found.", "MEDIA_BATCH_NOT_FOUND", 404);
  }

  return batch;
}

async function getAssetOrThrow(assetId: string): Promise<MediaAsset> {
  const asset = await getMediaRepository().getAssetById(assetId);

  if (!asset) {
    throw new MediaError("Media asset was not found.", "MEDIA_ASSET_NOT_FOUND", 404);
  }

  return asset;
}

/** Only a `draft` batch may be changed; `published` and `discarded` are terminal. */
function assertBatchDraft(batch: MediaBatch) {
  if (batch.status !== "draft") {
    throw conflict(`A ${batch.status} batch can no longer be changed.`);
  }
}

/** Issues the presigned `PUT` instruction for one asset, binding its stored disposition. */
async function issueUploadTicket(asset: MediaAsset): Promise<MediaUploadTicket> {
  const contentDisposition = contentDispositionFor(asset.kind, asset.filename);
  const { url, expiresIn } = await getObjectStore().presignPut({
    key: asset.objectKey,
    contentType: asset.contentType,
    contentDisposition,
    expiresInSeconds: resolveMediaUploadUrlTtlSeconds(),
  });

  return {
    assetId: asset.id,
    objectKey: asset.objectKey,
    uploadUrl: url,
    expiresIn,
    contentDisposition,
  };
}

const BLOCKED_MEDIA_MIME_TYPES = new Set([
  "text/html",
  "application/xhtml+xml",
  "image/svg+xml",
  "application/javascript",
  "text/javascript",
]);

function isBlockedContentType(contentType: string, filename: string): boolean {
  const normalizedType = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  const ext = filename.slice(filename.lastIndexOf(".") + 1).toLowerCase();

  return (
    BLOCKED_MEDIA_MIME_TYPES.has(normalizedType) ||
    ext === "html" ||
    ext === "htm" ||
    ext === "svg" ||
    ext === "js" ||
    ext === "mjs"
  );
}

/**
 * Creates a batch and its pending assets, then issues one presigned `PUT` per asset. The bytes go
 * directly from the browser to object storage; the application only ever holds metadata
 * (`ADR-003`). A `scholar` (their own Creator Studio upload) or an administrator may open a batch.
 */
export async function createBatch(actor: MediaActor, input: CreateBatchInput): Promise<CreateBatchResult> {
  assertCanUpload(actor);

  const parsed = parseMediaSchema(createBatchSchema, input);
  const blocked = parsed.files.find((file) => isBlockedContentType(file.contentType, file.filename));

  if (blocked) {
    throw new MediaError(
      `${blocked.filename} uses a disallowed active content type (${blocked.contentType}).`,
      "MEDIA_VALIDATION_FAILED",
      400,
    );
  }

  const maxUploadBytes = resolveMediaMaxUploadBytes();
  const oversized = parsed.files.find((file) => file.sizeBytes > maxUploadBytes);

  if (oversized) {
    throw new MediaError(
      `${oversized.filename} exceeds the ${maxUploadBytes} byte upload limit.`,
      "MEDIA_VALIDATION_FAILED",
      400,
    );
  }

  const now = new Date().toISOString();
  const batchId = randomUUID();
  const batch: MediaBatch = {
    id: batchId,
    ownerId: actor.id,
    label: parsed.label ?? `Ingestion · ${parsed.files.length} files`,
    status: "draft",
    createdAt: now,
    updatedAt: now,
    publishedAt: undefined,
  };

  const assets: MediaAsset[] = parsed.files.map((file) => {
    const assetId = randomUUID();

    return {
      id: assetId,
      batchId,
      filename: file.filename,
      contentType: file.contentType,
      sizeBytes: file.sizeBytes,
      objectKey: buildObjectKey(batchId, assetId, file.filename),
      kind: classifyContentType(file.contentType, file.filename),
      tags: [],
      status: "pending",
      createdAt: now,
    };
  });

  await getMediaRepository().createBatch(batch, assets);

  const uploads = await Promise.all(assets.map((asset) => issueUploadTicket(asset)));

  return { batch, assets, uploads };
}

/**
 * Re-issues a presigned `PUT` for an asset whose upload stalled or failed, so the browser can try
 * again without starting a new batch. The batch owner (or an administrator) only.
 */
export async function reissueAssetUpload(actor: MediaActor, assetId: string): Promise<MediaUploadTicket> {
  const asset = await getAssetOrThrow(assetId);
  const batch = await getBatchOrThrow(asset.batchId);
  assertCanWriteBatch(actor, batch);
  assertBatchDraft(batch);

  return issueUploadTicket(asset);
}

/** The object key prefix a video asset's ladder is written under. */
function hlsOutputPrefix(objectKey: string): string {
  const slash = objectKey.lastIndexOf("/");
  const directory = slash === -1 ? objectKey : objectKey.slice(0, slash);

  return `${directory}/hls`;
}

/**
 * Enqueues the HLS ladder for a freshly-uploaded video asset (`§4.3`). Idempotent by asset: a
 * re-upload reuses the live job rather than queuing a duplicate (`transcode-types.ts`).
 */
async function enqueueTranscodeJobForAsset(asset: MediaAsset): Promise<void> {
  const repository = getTranscodeJobsRepository();
  const live = await repository.findLiveJobByAssetId(asset.id);

  if (live) {
    return;
  }

  const now = new Date().toISOString();

  await repository.enqueueJob({
    id: randomUUID(),
    assetId: asset.id,
    sourceKey: asset.objectKey,
    outputPrefix: hlsOutputPrefix(asset.objectKey),
    status: "queued",
    attempts: 0,
    createdAt: now,
    updatedAt: now,
  });
}

/**
 * Confirms that an asset's bytes have landed in storage: the object is read back via `head` and,
 * when present, the asset is marked `uploaded` with the verified size. When the object is absent
 * the asset is marked `failed` and the caller is told, so the client can retry within the URL's
 * lifetime. The batch owner (or an administrator) only.
 */
export async function completeAssetUpload(actor: MediaActor, assetId: string): Promise<MediaAsset> {
  const asset = await getAssetOrThrow(assetId);
  const batch = await getBatchOrThrow(asset.batchId);
  assertCanWriteBatch(actor, batch);
  assertBatchDraft(batch);

  const objectStore = getObjectStore();
  const metadata = await objectStore.head(asset.objectKey);

  if (!metadata) {
    await getMediaRepository().updateAsset({ ...asset, status: "failed", uploadedAt: undefined });

    throw new MediaError("The uploaded object was not found in storage.", "MEDIA_OBJECT_MISSING", 404);
  }

  const maxUploadBytes = resolveMediaMaxUploadBytes();
  const actualSizeBytes = metadata.sizeBytes > 0 ? metadata.sizeBytes : asset.sizeBytes;

  if (actualSizeBytes > maxUploadBytes) {
    await objectStore.remove(asset.objectKey);
    await getMediaRepository().updateAsset({ ...asset, status: "failed", uploadedAt: undefined });

    throw new MediaError(
      `${asset.filename} exceeds the ${maxUploadBytes} byte upload limit.`,
      "MEDIA_VALIDATION_FAILED",
      400,
    );
  }

  const uploaded: MediaAsset = {
    ...asset,
    // The stored object is the source of truth for size; the client's declaration is only a hint.
    sizeBytes: actualSizeBytes,
    status: "uploaded",
    uploadedAt: new Date().toISOString(),
  };

  // Queue the ladder **before** flipping the asset to `uploaded`. `publishBatch` treats an asset as
  // publishable the moment it reads `uploaded`, so if the status write preceded the enqueue a
  // concurrent publish could accept the batch with a video whose transcode was never queued (`P1`).
  // The bytes are already verified above, so the source the runner needs is present.
  if (uploaded.kind === "video") {
    await enqueueTranscodeJobForAsset(uploaded);
  }

  await getMediaRepository().updateAsset(uploaded);

  return uploaded;
}

/** Corrects an asset's mapping — its kind and tags — while the batch is still a draft. */
export async function updateAssetMapping(
  actor: MediaActor,
  assetId: string,
  input: UpdateAssetInput,
): Promise<MediaAsset> {
  const parsed = parseMediaSchema(updateAssetSchema, input);
  const asset = await getAssetOrThrow(assetId);
  const batch = await getBatchOrThrow(asset.batchId);
  assertCanWriteBatch(actor, batch);
  assertBatchDraft(batch);

  const updated: MediaAsset = {
    ...asset,
    kind: parsed.kind ?? asset.kind,
    tags: parsed.tags ?? asset.tags,
  };

  await getMediaRepository().updateAsset(updated);

  return updated;
}

/** The batch register, newest-created first and capped at the page size. Administrators only. */
export async function listBatches(
  actor: MediaActor,
  input: ListBatchesInput = {},
): Promise<MediaBatchSummary[]> {
  assertCanManage(actor);

  return getMediaRepository().listBatches(normalizeBatchLimit(input.limit));
}

/** One batch together with its assets — the workbench detail read. Administrators only. */
export async function getBatchDetail(actor: MediaActor, batchId: string): Promise<MediaBatchDetail> {
  assertCanManage(actor);

  const batch = await getBatchOrThrow(batchId);
  const assets = await getMediaRepository().listAssetsByBatchId(batch.id);

  return { batch, assets };
}

/**
 * Publishes a draft batch once every asset has finished uploading. The write is guarded by the
 * client's last-read `updatedAt`; a batch changed elsewhere is refused. Administrators only.
 */
export async function publishBatch(
  actor: MediaActor,
  batchId: string,
  expectedUpdatedAt: string,
): Promise<MediaBatch> {
  assertCanManage(actor);

  const batch = await getBatchOrThrow(batchId);
  assertBatchDraft(batch);

  const assets = await getMediaRepository().listAssetsByBatchId(batch.id);

  if (!isBatchPublishable(assets)) {
    throw new MediaError(
      "Every asset must finish uploading before the batch can be published.",
      "MEDIA_UPLOAD_INCOMPLETE",
      409,
    );
  }

  const now = new Date().toISOString();
  const updated: MediaBatch = { ...batch, status: "published", publishedAt: now, updatedAt: now };
  const written = await getMediaRepository().updateBatchIfUnchanged(updated, expectedUpdatedAt);

  if (!written) {
    throw conflict("The batch was changed elsewhere. Reload it and try again.");
  }

  return updated;
}

/**
 * Resolves a media asset the actor may link to their own content, enforcing the ownership boundary
 * that replaces the old free-text video/PDF reference. An administrator reaches any asset; every
 * other actor only the assets whose owning batch they own, so an episode owner can never link
 * another scholar's video — nor a research item another scholar's PDF — to their content. The asset
 * must also be `uploaded` and of the expected kind, so an unfinished upload or the wrong kind of
 * object cannot be linked.
 */
export async function resolveLinkableAsset(
  actor: MediaActor,
  assetId: string,
  expectedKind: MediaAssetKind,
): Promise<MediaAsset> {
  const asset = await getAssetOrThrow(assetId);
  const batch = await getBatchOrThrow(asset.batchId);

  assertCanWriteBatch(actor, batch);

  if (asset.kind !== expectedKind) {
    throw new MediaError(`The linked asset must be a ${expectedKind}.`, "MEDIA_VALIDATION_FAILED", 400);
  }

  if (asset.status !== "uploaded") {
    throw new MediaError(
      "The linked asset has not finished uploading.",
      "MEDIA_UPLOAD_INCOMPLETE",
      409,
    );
  }

  return asset;
}

/**
 * The delivery reference an episode's HLS lane plays: the master playlist object key derived from the
 * linked video asset. The client never supplies this — the composition root derives it from the
 * owned asset it just resolved, so an episode's video can only ever be one its author uploaded.
 */
export function resolveEpisodeVideoReference(asset: MediaAsset): string {
  return `${hlsOutputPrefix(asset.objectKey)}/master.m3u8`;
}

/**
 * Discards a draft batch and best-effort removes its objects from storage. The lifecycle write is
 * guarded by the client's last-read `updatedAt`; objects are removed only after it succeeds.
 * Administrators only.
 */
export async function discardBatch(
  actor: MediaActor,
  batchId: string,
  expectedUpdatedAt: string,
): Promise<MediaBatch> {
  assertCanManage(actor);

  const batch = await getBatchOrThrow(batchId);
  assertBatchDraft(batch);

  const updated: MediaBatch = { ...batch, status: "discarded", updatedAt: new Date().toISOString() };
  const written = await getMediaRepository().updateBatchIfUnchanged(updated, expectedUpdatedAt);

  if (!written) {
    throw conflict("The batch was changed elsewhere. Reload it and try again.");
  }

  const objectStore = getObjectStore();
  const assets = await getMediaRepository().listAssetsByBatchId(batch.id);

  // Remove each asset's source *and* its transcoded ladder: the HLS outputs live under a sibling
  // `.../hls` prefix, so deleting only the source key would strand the whole ladder (`§4.3`).
  await Promise.all(
    assets.flatMap((asset) => [
      objectStore.remove(asset.objectKey),
      objectStore.removePrefix(hlsOutputPrefix(asset.objectKey)),
    ]),
  );

  return updated;
}

import type { AccessClaims, UserRole } from "@/src/modules/identity/domain/auth-types";

/**
 * The kind of binary asset, derived from its content type when the batch is created and editable
 * by the operator afterwards (`media-state.ts#classifyContentType`). It mirrors the categories the
 * Stitch ingestion workbench distinguishes — video, document, image, archive — plus `other`.
 */
export type MediaAssetKind = "video" | "document" | "image" | "archive" | "other";

/** Every asset kind — the single source for schema validation and UI option lists. */
export const MEDIA_ASSET_KINDS: readonly MediaAssetKind[] = ["video", "document", "image", "archive", "other"];

/**
 * An asset's ingestion state: a presigned upload is issued (`pending`), then the object is verified
 * in storage (`uploaded`) or the verification failed (`failed`). Only `uploaded` assets are
 * publishable.
 */
export type MediaAssetStatus = "pending" | "uploaded" | "failed";

/**
 * The batch lifecycle: a batch is `draft` while its assets upload, becomes `published` when its
 * uploaded assets are accepted, or `discarded` when the operator abandons it. A `published` batch
 * is terminal.
 */
export type MediaBatchStatus = "draft" | "published" | "discarded";

/** Every batch status — the single source for iteration and validation. */
export const MEDIA_BATCH_STATUSES: readonly MediaBatchStatus[] = ["draft", "published", "discarded"];

/**
 * A single binary asset belonging to a batch. The module stores the object *key* and its verified
 * metadata, never the bytes — bytes live in object storage (`ADR-003`).
 */
export type MediaAsset = {
  id: string;
  batchId: string;
  /** The client-supplied original name, used for display and the object key. */
  filename: string;
  /** The declared MIME type; size and type are validated against the ingestion policy. */
  contentType: string;
  sizeBytes: number;
  /** The object-storage key. The bytes are never read back by the application. */
  objectKey: string;
  kind: MediaAssetKind;
  tags: string[];
  status: MediaAssetStatus;
  createdAt: string;
  /** When the object was verified in storage. */
  uploadedAt?: string;
};

/** A batch of assets uploaded and mapped together — the unit the workbench operates on. */
export type MediaBatch = {
  id: string;
  /** The administrator who created the batch. */
  ownerId: string;
  label: string;
  status: MediaBatchStatus;
  createdAt: string;
  updatedAt: string;
  publishedAt?: string;
};

/** A batch with its asset counts, for the batch list. */
export type MediaBatchSummary = MediaBatch & {
  assetCount: number;
  uploadedCount: number;
};

/** A batch together with its assets, for the workbench detail. */
export type MediaBatchDetail = {
  batch: MediaBatch;
  assets: MediaAsset[];
};

/**
 * The acting user, passed into media use cases as plain data. The media module treats it as an
 * opaque actor; the app layer resolves it from the identity module.
 */
export type MediaActor = {
  id: string;
  roles: UserRole[];
  claims: AccessClaims;
};

/** A file the operator wants to ingest. Only its declared metadata is sent; the bytes go direct to storage. */
export type MediaFileInput = {
  filename: string;
  contentType: string;
  sizeBytes: number;
};

export type CreateBatchInput = {
  label?: string;
  files: MediaFileInput[];
};

/** The batch-register read: an optional page size, clamped by the service. */
export type ListBatchesInput = {
  limit?: number;
};

/** The editable mapping fields for an asset — its kind and tags. */
export type UpdateAssetInput = {
  kind?: MediaAssetKind;
  tags?: string[];
};

/** The per-asset presigned upload instruction handed back to the browser. */
export type MediaUploadTicket = {
  assetId: string;
  objectKey: string;
  uploadUrl: string;
  expiresIn: number;
  /** The exact `Content-Disposition` the browser must send with the `PUT` (signature-bound). */
  contentDisposition: string;
};

export type CreateBatchResult = {
  batch: MediaBatch;
  assets: MediaAsset[];
  uploads: MediaUploadTicket[];
};

/** The object-storage port (`ADR-003`). Implemented by the memory and R2 drivers. */
export type PresignedUploadInput = {
  key: string;
  contentType: string;
  /** The `Content-Disposition` to sign into the `PUT`, when one should be stored on the object. */
  contentDisposition?: string;
  expiresInSeconds: number;
};

export type PresignedUrl = {
  url: string;
  expiresIn: number;
};

export type ObjectMetadata = {
  sizeBytes: number;
};

/** The bytes and content type of an object read back from storage. */
export type ObjectBody = {
  bytes: Uint8Array;
  contentType: string;
};

export type ObjectStore = {
  /** A presigned `PUT` the browser uploads bytes to directly; the bytes never proxy through the app. */
  presignPut(input: PresignedUploadInput): Promise<PresignedUrl>;
  /** A presigned `GET` for reading an object back. */
  presignGet(key: string, expiresInSeconds: number): Promise<PresignedUrl>;
  /** Reads an object's bytes and content type, or `undefined` when it is absent — the playlist-broker read. */
  getObject(key: string): Promise<ObjectBody | undefined>;
  /**
   * Streams an object's bytes straight to a local file, returning `false` when it is absent. The
   * transcode executor uses this so a large mezzanine never lands in the Node heap.
   */
  downloadToFile(key: string, destPath: string): Promise<boolean>;
  /** Writes an object's bytes directly (server-side). Used by the transcode pipeline to store artifacts. */
  putObject(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  /** Reads an object's metadata, or `undefined` when it is absent — the upload-verification read. */
  head(key: string): Promise<ObjectMetadata | undefined>;
  /** Removes an object. Best-effort; a missing object is not an error. */
  remove(key: string): Promise<void>;
  /** Removes every object whose key begins with `prefix` — the HLS cascade-delete on discard. */
  removePrefix(prefix: string): Promise<void>;
  /** The public delivery URL for a key, when the driver fronts a public bucket; else `undefined`. */
  publicUrl(key: string): string | undefined;
};

export type MediaRepository = {
  /** Creates the batch and its pending assets in one write. */
  createBatch(batch: MediaBatch, assets: MediaAsset[]): Promise<void>;
  getBatchById(id: string): Promise<MediaBatch | undefined>;
  /** Up to `limit` batches, newest-created first, each with its asset counts. */
  listBatches(limit: number): Promise<MediaBatchSummary[]>;
  listAssetsByBatchId(batchId: string): Promise<MediaAsset[]>;
  getAssetById(id: string): Promise<MediaAsset | undefined>;
  updateAsset(asset: MediaAsset): Promise<void>;
  /**
   * Writes the batch only if the stored `updatedAt` still equals `expectedUpdatedAt`.
   * Returns `false` when another writer changed the row first.
   */
  updateBatchIfUnchanged(batch: MediaBatch, expectedUpdatedAt: string): Promise<boolean>;
};

export type MediaStore = {
  batches: Map<string, MediaBatch>;
  assets: Map<string, MediaAsset>;
};

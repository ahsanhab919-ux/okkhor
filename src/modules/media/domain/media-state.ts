import type { MediaAsset, MediaAssetKind } from "@/src/modules/media/domain/media-types";

const ARCHIVE_EXTENSIONS = ["zip", "rar", "7z", "tar", "gz"];
const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "webp", "svg", "avif"];
const VIDEO_EXTENSIONS = ["mp4", "mov", "webm", "m4v", "mkv", "avi"];
const DOCUMENT_EXTENSIONS = ["pdf", "csv", "txt", "md", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "json"];

function extensionOf(filename: string): string {
  const dot = filename.lastIndexOf(".");

  return dot >= 0 && dot < filename.length - 1 ? filename.slice(dot + 1).toLowerCase() : "";
}

/**
 * Classifies an asset from its declared MIME type, falling back to the filename extension. The
 * result pre-fills the operator's mapping table, where it can be corrected.
 */
export function classifyContentType(contentType: string, filename: string): MediaAssetKind {
  const type = contentType.toLowerCase();
  const extension = extensionOf(filename);

  if (type.startsWith("video/") || VIDEO_EXTENSIONS.includes(extension)) {
    return "video";
  }

  if (type.startsWith("image/") || IMAGE_EXTENSIONS.includes(extension)) {
    return "image";
  }

  if (ARCHIVE_EXTENSIONS.includes(extension) || type === "application/zip" || type === "application/x-zip-compressed") {
    return "archive";
  }

  if (
    type.startsWith("text/") ||
    type === "application/pdf" ||
    type.startsWith("application/vnd.") ||
    DOCUMENT_EXTENSIONS.includes(extension)
  ) {
    return "document";
  }

  return "other";
}

/** How many of a batch's assets have been verified in storage. */
export function countUploadedAssets(assets: readonly MediaAsset[]): number {
  return assets.filter((asset) => asset.status === "uploaded").length;
}

/** A batch is publishable only when it has at least one asset and every asset is uploaded. */
export function isBatchPublishable(assets: readonly MediaAsset[]): boolean {
  return assets.length > 0 && assets.every((asset) => asset.status === "uploaded");
}

/** The filename suffix used both in the object key and in the stored `Content-Disposition`. */
function sanitizeFilename(filename: string): string {
  const sanitized = filename
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^[.-]+|[.-]+$/g, "")
    .slice(0, 120);

  return !sanitized || sanitized === "." || sanitized === ".." ? "file" : sanitized;
}

/**
 * Builds the object key for an asset. The key is opaque and collision-free (batch + asset id); the
 * original filename is preserved as a readable, sanitized suffix so the stored object is
 * recognizable in the bucket.
 */
export function buildObjectKey(batchId: string, assetId: string, filename: string): string {
  return `media/${batchId}/${assetId}/${sanitizeFilename(filename)}`;
}

/**
 * The `Content-Disposition` an object is delivered with: `inline` for kinds a browser may safely
 * render (image/video), `attachment` for everything else, so a mislabelled document cannot execute
 * in the media origin (SP4 §6.8, D-7).
 */
export function contentDispositionFor(kind: MediaAssetKind, filename: string): string {
  const disposition = kind === "image" || kind === "video" ? "inline" : "attachment";

  return `${disposition}; filename="${sanitizeFilename(filename)}"`;
}

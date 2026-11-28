import type { MediaAssetKind, MediaAssetStatus, MediaBatchStatus } from "@/src/modules/media/domain/media-types";

/**
 * The human labels for the media lifecycle. Exhaustive maps, so adding a status or kind to the
 * union is a compile error here until it is labelled. They live in a leaf module so both the server
 * views and the client workbench share one definition.
 */
export const MEDIA_BATCH_STATUS_LABELS: Record<MediaBatchStatus, string> = {
  draft: "Draft",
  published: "Published",
  discarded: "Discarded",
};

export const MEDIA_ASSET_STATUS_LABELS: Record<MediaAssetStatus, string> = {
  pending: "Pending",
  uploaded: "Ready",
  failed: "Failed",
};

export const MEDIA_ASSET_KIND_LABELS: Record<MediaAssetKind, string> = {
  video: "Video",
  document: "Document",
  image: "Image",
  archive: "Archive",
  other: "Other",
};

import type { Locale } from "@/src/modules/platform/domain/locale";
import type { MediaAssetKind, MediaAssetStatus, MediaBatchStatus } from "@/src/modules/media/domain/media-types";

/**
 * The human labels for the media lifecycle, per locale. Exhaustive maps, so adding a status or kind
 * to the union is a compile error here until it is labelled. They live in a leaf module so both the
 * server views and the client workbench share one definition.
 */
export const MEDIA_BATCH_STATUS_LABELS: Record<Locale, Record<MediaBatchStatus, string>> = {
  en: {
    draft: "Draft",
    published: "Published",
    discarded: "Discarded",
  },
  bn: {
    draft: "খসড়া",
    published: "প্রকাশিত",
    discarded: "বাতিল",
  },
};

export const MEDIA_ASSET_STATUS_LABELS: Record<Locale, Record<MediaAssetStatus, string>> = {
  en: {
    pending: "Pending",
    uploaded: "Ready",
    failed: "Failed",
  },
  bn: {
    pending: "অপেক্ষমাণ",
    uploaded: "প্রস্তুত",
    failed: "ব্যর্থ",
  },
};

export const MEDIA_ASSET_KIND_LABELS: Record<Locale, Record<MediaAssetKind, string>> = {
  en: {
    video: "Video",
    document: "Document",
    image: "Image",
    archive: "Archive",
    other: "Other",
  },
  bn: {
    video: "ভিডিও",
    document: "নথি",
    image: "ছবি",
    archive: "আর্কাইভ",
    other: "অন্যান্য",
  },
};

/** The human label for a batch's status in the requested locale. */
export function mediaBatchStatusLabel(status: MediaBatchStatus, locale: Locale): string {
  return MEDIA_BATCH_STATUS_LABELS[locale][status];
}

/** The human label for an asset's ingestion status in the requested locale. */
export function mediaAssetStatusLabel(status: MediaAssetStatus, locale: Locale): string {
  return MEDIA_ASSET_STATUS_LABELS[locale][status];
}

/** The human label for an asset's kind in the requested locale. */
export function mediaAssetKindLabel(kind: MediaAssetKind, locale: Locale): string {
  return MEDIA_ASSET_KIND_LABELS[locale][kind];
}

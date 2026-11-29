import type { VideoFormat, VideoLanguage, VideoStatus } from "@/src/modules/video/domain/video-types";

export const STATUS_LABELS: Record<VideoStatus, string> = {
  queued: "Queued",
  in_production: "In production",
  published: "Published",
};

/** The human label for a production's status, used by the roster rows. */
export function videoStatusLabel(status: VideoStatus): string {
  return STATUS_LABELS[status];
}

export const LANGUAGE_LABELS: Record<VideoLanguage, string> = {
  bn: "Bangla",
  en: "English",
};

/** The human label for a narration language, used by the compose form and the roster rows. */
export function videoLanguageLabel(language: VideoLanguage): string {
  return LANGUAGE_LABELS[language];
}

export const FORMAT_LABELS: Record<VideoFormat, string> = {
  landscape: "Landscape",
  portrait: "Portrait",
  square: "Square",
};

/** The human label for a distribution format, used by the compose form and the roster rows. */
export function videoFormatLabel(format: VideoFormat): string {
  return FORMAT_LABELS[format];
}

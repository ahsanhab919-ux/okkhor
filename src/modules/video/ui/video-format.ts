import type { Locale } from "@/src/modules/platform/domain/locale";
import type { VideoFormat, VideoLanguage, VideoStatus } from "@/src/modules/video/domain/video-types";

export const STATUS_LABELS: Record<Locale, Record<VideoStatus, string>> = {
  en: {
    queued: "Queued",
    in_production: "In production",
    published: "Published",
  },
  bn: {
    queued: "সারিতে",
    in_production: "নির্মাণাধীন",
    published: "প্রকাশিত",
  },
};

/** The human label for a production's status in the requested locale, used by the roster rows. */
export function videoStatusLabel(status: VideoStatus, locale: Locale): string {
  return STATUS_LABELS[locale][status];
}

export const LANGUAGE_LABELS: Record<Locale, Record<VideoLanguage, string>> = {
  en: {
    bn: "Bangla",
    en: "English",
  },
  bn: {
    bn: "বাংলা",
    en: "ইংরেজি",
  },
};

/** The human label for a narration language in the requested locale, used by the form and rows. */
export function videoLanguageLabel(language: VideoLanguage, locale: Locale): string {
  return LANGUAGE_LABELS[locale][language];
}

export const FORMAT_LABELS: Record<Locale, Record<VideoFormat, string>> = {
  en: {
    landscape: "Landscape",
    portrait: "Portrait",
    square: "Square",
  },
  bn: {
    landscape: "ল্যান্ডস্কেপ",
    portrait: "পোর্ট্রেট",
    square: "স্কয়ার",
  },
};

/** The human label for a distribution format in the requested locale, used by the form and rows. */
export function videoFormatLabel(format: VideoFormat, locale: Locale): string {
  return FORMAT_LABELS[locale][format];
}

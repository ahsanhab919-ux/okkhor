import type {
  AnnouncementChannel,
  AnnouncementSegment,
  AnnouncementStatus,
} from "@/src/modules/communications/domain/announcement-types";
import type { Locale } from "@/src/modules/platform/domain/locale";

export const SEGMENT_LABELS: Record<Locale, Record<AnnouncementSegment, string>> = {
  en: {
    all: "All members",
    scholars: "Scholars",
  },
  bn: {
    all: "সব সদস্য",
    scholars: "স্কলার",
  },
};

/** The human label for a target segment in the requested locale, used by the form and rows. */
export function segmentLabel(segment: AnnouncementSegment, locale: Locale): string {
  return SEGMENT_LABELS[locale][segment];
}

export const CHANNEL_LABELS: Record<Locale, Record<AnnouncementChannel, string>> = {
  en: {
    in_app: "In-app",
    email: "Email",
  },
  bn: {
    in_app: "ইন-অ্যাপ",
    email: "ইমেইল",
  },
};

/** The human label for a delivery channel in the requested locale, used by the form and rows. */
export function channelLabel(channel: AnnouncementChannel, locale: Locale): string {
  return CHANNEL_LABELS[locale][channel];
}

export const STATUS_LABELS: Record<Locale, Record<AnnouncementStatus, string>> = {
  en: {
    draft: "Draft",
    published: "Published",
  },
  bn: {
    draft: "খসড়া",
    published: "প্রকাশিত",
  },
};

/** The human label for an announcement's status in the requested locale, used by the rows. */
export function announcementStatusLabel(status: AnnouncementStatus, locale: Locale): string {
  return STATUS_LABELS[locale][status];
}

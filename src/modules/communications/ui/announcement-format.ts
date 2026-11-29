import type {
  AnnouncementChannel,
  AnnouncementSegment,
  AnnouncementStatus,
} from "@/src/modules/communications/domain/announcement-types";

export const SEGMENT_LABELS: Record<AnnouncementSegment, string> = {
  all: "All members",
  scholars: "Scholars",
};

/** The human label for a target segment, used by the composer and the history rows. */
export function segmentLabel(segment: AnnouncementSegment): string {
  return SEGMENT_LABELS[segment];
}

export const CHANNEL_LABELS: Record<AnnouncementChannel, string> = {
  in_app: "In-app",
  email: "Email",
};

/** The human label for a delivery channel, used by the composer and the history rows. */
export function channelLabel(channel: AnnouncementChannel): string {
  return CHANNEL_LABELS[channel];
}

export const STATUS_LABELS: Record<AnnouncementStatus, string> = {
  draft: "Draft",
  published: "Published",
};

/** The human label for an announcement's status, used by the history rows. */
export function announcementStatusLabel(status: AnnouncementStatus): string {
  return STATUS_LABELS[status];
}

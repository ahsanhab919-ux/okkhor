import { z } from "zod";

import {
  ANNOUNCEMENT_CHANNELS,
  ANNOUNCEMENT_SEGMENTS,
  ANNOUNCEMENT_STATUSES,
} from "@/src/modules/communications/domain/announcement-types";

/**
 * The compose payload. `title` and `body` are required and non-empty; `segment` and `channel` are
 * closed sets (`broadcast-center-slice.md` §6). The message is plain text — the Stitch composer's
 * rich-text toolbar has no backing renderer and is omitted.
 */
export const createAnnouncementSchema = z.object({
  title: z.string().trim().min(1, "A title is required.").max(160, "The title is too long."),
  body: z.string().trim().min(1, "A message is required.").max(2000, "The message is too long."),
  segment: z.enum(ANNOUNCEMENT_SEGMENTS, {
    message: "A segment must be all members or scholars.",
  }),
  channel: z.enum(ANNOUNCEMENT_CHANNELS, {
    message: "A channel must be in-app or email.",
  }),
});

export type CreateAnnouncementPayload = z.infer<typeof createAnnouncementSchema>;

/**
 * The transition payload: the announcement to advance and the status to set
 * (`broadcast-center-slice.md` §6).
 */
export const advanceAnnouncementSchema = z.object({
  id: z.string().trim().min(1, "An announcement id is required."),
  status: z.enum(ANNOUNCEMENT_STATUSES, {
    message: "A status must be draft or published.",
  }),
});

export type AdvanceAnnouncementPayload = z.infer<typeof advanceAnnouncementSchema>;

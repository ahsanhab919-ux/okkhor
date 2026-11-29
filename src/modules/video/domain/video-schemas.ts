import { z } from "zod";

import { VIDEO_FORMATS, VIDEO_LANGUAGES, VIDEO_STATUSES } from "@/src/modules/video/domain/video-types";

/**
 * The compose payload. `title` is required and non-empty; `language` and `format` are closed sets
 * (`video-studio-slice.md` §6).
 */
export const createVideoProductionSchema = z.object({
  title: z.string().trim().min(1, "A title is required.").max(160, "The title is too long."),
  language: z.enum(VIDEO_LANGUAGES, { message: "A language must be one of the supported narration languages." }),
  format: z.enum(VIDEO_FORMATS, { message: "A format must be one of the supported distribution formats." }),
});

export type CreateVideoProductionPayload = z.infer<typeof createVideoProductionSchema>;

/**
 * The transition payload: the production to advance and the status to set (`video-studio-slice.md` §6).
 */
export const advanceVideoProductionSchema = z.object({
  id: z.string().trim().min(1, "A production id is required."),
  status: z.enum(VIDEO_STATUSES, { message: "A status must be queued, in_production, or published." }),
});

export type AdvanceVideoProductionPayload = z.infer<typeof advanceVideoProductionSchema>;

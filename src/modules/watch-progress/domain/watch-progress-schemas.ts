import { z } from "zod";

/** The maximum position a title may report — 24 hours — so a bad client cannot store nonsense. */
const MAX_POSITION_SECONDS = 24 * 60 * 60;

/** The telemetry payload the player writes as it plays. `episodeId` names a published episode. */
export const recordWatchProgressSchema = z.object({
  episodeId: z.string().trim().min(1, "An episode id is required.").max(100, "The episode id is too long."),
  positionSeconds: z
    .number()
    .nonnegative("The position cannot be negative.")
    .max(MAX_POSITION_SECONDS, "The position is beyond a day of playback."),
  completed: z.boolean().optional(),
});

export type RecordWatchProgressPayload = z.infer<typeof recordWatchProgressSchema>;

/** The member's request to remove one research item's history from the latest resume rail. */
export const removeWatchProgressQuerySchema = z.object({
  itemId: z
    .string()
    .trim()
    .min(1, "A research item id is required.")
    .max(100, "The research item id is too long."),
});

export type RemoveWatchProgressQuery = z.infer<typeof removeWatchProgressQuerySchema>;

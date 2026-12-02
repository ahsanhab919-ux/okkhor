import { z } from "zod";

import { ANALYTICS_EVENT_NAMES } from "@/src/modules/analytics/domain/analytics-types";

/**
 * The event payload a browser or server emits. `userId` is deliberately absent — the route resolves
 * it from the session so a viewer cannot attribute events to another member.
 */
export const recordEventSchema = z.object({
  name: z.enum(ANALYTICS_EVENT_NAMES, {
    message: "An event name must be one of the launch taxonomy.",
  }),
  sessionId: z
    .string()
    .trim()
    .min(1, "A session id is required.")
    .max(200, "The session id is too long."),
  episodeId: z
    .string()
    .trim()
    .min(1, "The episode id is empty.")
    .max(200, "The episode id is too long.")
    .optional(),
  properties: z.record(z.string(), z.unknown()).optional(),
  occurredAt: z.string().trim().min(1, "The timestamp is empty.").optional(),
});

export type RecordEventPayload = z.infer<typeof recordEventSchema>;

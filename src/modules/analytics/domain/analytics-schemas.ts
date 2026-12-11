import { z } from "zod";

import { ANALYTICS_EVENT_NAMES } from "@/src/modules/analytics/domain/analytics-types";
import { qoeSummaryPropertiesSchema } from "@/src/modules/analytics/domain/qoe-schemas";

/**
 * The event payload a browser or server emits. `userId` is deliberately absent — the route resolves
 * it from the session so a viewer cannot attribute events to another member. A `qoe_summary` carries
 * its numeric §6.2 measurement in `properties`, which is validated here; every other event keeps its
 * free-form, opaque properties.
 */
export const recordEventSchema = z
  .object({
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
  })
  .superRefine((value, ctx) => {
    if (value.name !== "qoe_summary") {
      return;
    }

    const result = qoeSummaryPropertiesSchema.safeParse(value.properties ?? {});

    if (!result.success) {
      for (const issue of result.error.issues) {
        ctx.addIssue({
          code: "custom",
          message: `Invalid QoE property ${issue.path.join(".") || "(root)"}: ${issue.message}`,
          path: ["properties", ...issue.path],
        });
      }
    }
  });

export type RecordEventPayload = z.infer<typeof recordEventSchema>;

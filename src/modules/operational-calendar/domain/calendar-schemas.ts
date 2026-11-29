import { z } from "zod";

import { isIanaTimeZone } from "@/src/modules/operational-calendar/domain/calendar-readiness";
import {
  CALENDAR_CONFIDENCES,
  CALENDAR_IMPACTS,
  CALENDAR_RECURRENCES,
  PREPARATION_ACTION_KINDS,
} from "@/src/modules/operational-calendar/domain/calendar-types";

/** A required ISO-8601 instant that parses to a real date (`operational-calendar.md` §3). */
const isoInstantSchema = z
  .string()
  .trim()
  .min(1, "A time is required.")
  .refine((value) => !Number.isNaN(Date.parse(value)), "The time is not a valid ISO-8601 instant.");

/**
 * An optional free-text note. A blank string is treated as "no note", so a form may submit an empty
 * field; it is bounded only when present.
 */
const optionalNoteSchema = z
  .string()
  .trim()
  .max(2000, "The note must be 2000 characters or fewer.")
  .transform((value) => (value.length === 0 ? undefined : value));

/**
 * The create-event payload — the §3 fields an administrator supplies. `name`, `windowStart`,
 * `windowEnd`, `timezone`, `region`, `recurrence`, `confidence`, `expectedImpact`, and `owner` are
 * required; `criticalPaths` defaults to an empty list; `recurrenceRule` is required when the event
 * recurs and `expiresAt` is required when it does not (`operational-calendar.md` §3, §3.1).
 */
export const createCalendarEventSchema = z
  .object({
    name: z.string().trim().min(1, "A name is required.").max(200, "The name is too long."),
    windowStart: isoInstantSchema,
    windowEnd: isoInstantSchema,
    timezone: z
      .string()
      .trim()
      .min(1, "A timezone is required.")
      .refine(isIanaTimeZone, "The timezone must be a recognized IANA timezone."),
    region: z.string().trim().min(1, "A region is required.").max(80, "The region is too long."),
    recurrence: z.enum(CALENDAR_RECURRENCES, { message: "A recurrence must be one of the supported values." }),
    recurrenceRule: z.string().trim().max(200, "The recurrence rule is too long.").optional(),
    confidence: z.enum(CALENDAR_CONFIDENCES, { message: "A confidence must be low, medium, or high." }),
    expectedImpact: z.enum(CALENDAR_IMPACTS, { message: "An expected impact must be low, medium, or high." }),
    criticalPaths: z
      .array(z.string().trim().min(1, "A critical path cannot be blank."))
      .max(8, "At most 8 critical paths may be named.")
      .default([]),
    expiresAt: isoInstantSchema.optional(),
    owner: z.string().trim().min(1, "An owner is required.").max(120, "The owner is too long."),
    notes: optionalNoteSchema.optional(),
  })
  .refine((value) => Date.parse(value.windowEnd) > Date.parse(value.windowStart), {
    message: "The window end must be after the window start.",
    path: ["windowEnd"],
  })
  .superRefine((value, ctx) => {
    if (value.recurrence !== "none" && value.recurrenceRule === undefined) {
      ctx.addIssue({
        code: "custom",
        message: "A recurrence rule is required when the event recurs.",
        path: ["recurrenceRule"],
      });
    }

    if (value.recurrence === "none" && value.expiresAt === undefined) {
      ctx.addIssue({
        code: "custom",
        message: "An expiry is required for an ad-hoc (non-recurring) event.",
        path: ["expiresAt"],
      });
    }
  });

export type CreateCalendarEventPayload = z.infer<typeof createCalendarEventSchema>;

/**
 * The record-action payload: the event to attach the action to, the §6 action kind, and an optional
 * note. The confirmer and timestamp are stamped by the service (`operational-calendar.md` §6).
 */
export const recordPreparationActionSchema = z.object({
  eventId: z.string().trim().min(1, "A calendar event id is required."),
  kind: z.enum(PREPARATION_ACTION_KINDS, { message: "A preparation action must be a supported kind." }),
  note: optionalNoteSchema.optional(),
});

export type RecordPreparationActionPayload = z.infer<typeof recordPreparationActionSchema>;

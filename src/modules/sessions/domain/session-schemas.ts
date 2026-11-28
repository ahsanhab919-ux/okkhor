import { z } from "zod";

export const DEFAULT_SESSION_PAGE_SIZE = 20;
export const MAX_SESSION_PAGE_SIZE = 50;

/**
 * Parses the sessions `limit`. An absent, non-numeric, or non-positive value falls back to the
 * default page size and any value above the maximum is clamped, so the parse never fails — `limit`
 * is a best-effort narrowing, matching the other lists' clamps (`journal-club-sessions-slice.md` §6).
 */
function clampLimit(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number.parseInt(String(value ?? ""), 10);

  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_SESSION_PAGE_SIZE;
  }

  return Math.min(Math.floor(parsed), MAX_SESSION_PAGE_SIZE);
}

/**
 * A required scheduled time that parses to a real instant. The "must be in the future" rule needs
 * `Date.now()` and is enforced by the service, not the schema.
 */
const scheduledAtSchema = z
  .string()
  .trim()
  .min(1, "A scheduled time is required.")
  .refine((value) => !Number.isNaN(Date.parse(value)), "The scheduled time is not a valid date.");

/** The session length in minutes; when given it must be a positive whole number. */
const durationMinutesSchema = z
  .number()
  .refine(
    (value) => Number.isInteger(value) && value > 0,
    "The duration must be a positive whole number of minutes.",
  );

/**
 * The schedule payload. `researchItemId`, `title`, and `location` are required and non-empty;
 * `scheduledAt` must parse to a real instant; `durationMinutes` is optional and defaults in the
 * service. The referenced item's published check is a composition-root concern
 * (`journal-club-sessions-slice.md` §6.3).
 */
export const createSessionSchema = z.object({
  researchItemId: z
    .string()
    .trim()
    .min(1, "A research item id is required.")
    .max(200, "The research item id is too long."),
  title: z.string().trim().min(1, "A title is required.").max(200, "The title is too long."),
  description: z.string().trim().max(2000, "The description is too long.").optional(),
  scheduledAt: scheduledAtSchema,
  durationMinutes: durationMinutesSchema.optional(),
  location: z.string().trim().min(1, "A location is required.").max(500, "The location is too long."),
});

/** The edit payload: every field is optional, so a PATCH may send a partial change. */
export const updateSessionSchema = z.object({
  title: z.string().trim().min(1, "A title is required.").max(200, "The title is too long.").optional(),
  description: z.string().trim().max(2000, "The description is too long.").optional(),
  scheduledAt: scheduledAtSchema.optional(),
  durationMinutes: durationMinutesSchema.optional(),
  location: z.string().trim().min(1, "A location is required.").max(500, "The location is too long.").optional(),
});

/** The RSVP payload: a member is either going or not going. */
export const setRsvpSchema = z.object({
  status: z.enum(["going", "not_going"], {
    message: "An RSVP status must be going or not_going.",
  }),
});

export const listSessionsSchema = z
  .object({ limit: z.unknown().optional() })
  .transform(({ limit }) => ({ limit: clampLimit(limit) }));

export type CreateSessionPayload = z.infer<typeof createSessionSchema>;
export type UpdateSessionPayload = z.infer<typeof updateSessionSchema>;
export type SetRsvpPayload = z.infer<typeof setRsvpSchema>;
export type ListSessionsPayload = z.infer<typeof listSessionsSchema>;

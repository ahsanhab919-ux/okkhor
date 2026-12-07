import { z } from "zod";

/** The statuses staff may set: save a draft, or submit the episode for review. */
const authoringStatusSchema = z.enum(["draft", "submitted"]);

/** The statuses a publisher may set: claim, publish, or send back. */
const reviewStatusSchema = z.enum(["under_review", "published", "changes_requested"], {
  message: "A review outcome must be under_review, published, or changes_requested.",
});

const narrationLanguageSchema = z.enum(["bn", "en"]);
const accessLevelSchema = z.enum(["free", "members_only"]);
const captionLanguageSchema = z.enum(["bn", "en"]);

/**
 * One caption track. Exactly one of `assetId` or `providerReference` is set — the same invariant
 * the `episode_caption_tracks` CHECK constraint enforces, so a bad payload fails here with a
 * readable message rather than at the database.
 */
const captionTrackSchema = z
  .object({
    language: captionLanguageSchema,
    assetId: z.string().trim().min(1).max(200).optional(),
    providerReference: z.string().trim().min(1).max(2048).optional(),
  })
  .refine((track) => Boolean(track.assetId) !== Boolean(track.providerReference), {
    message: "A caption track needs exactly one of an asset id or a provider reference.",
  });

const captionTracksSchema = z
  .array(captionTrackSchema)
  .max(2)
  .refine((tracks) => new Set(tracks.map((track) => track.language)).size === tracks.length, {
    message: "A caption track can only be added once per language.",
  });

/** A duration is optional to save; it must be a positive whole number of seconds when set. */
const durationSecondsSchema = z
  .number()
  .int("The duration must be a whole number of seconds.")
  .positive("The duration must be greater than zero.")
  .max(86_400, "The duration is implausibly long.")
  .optional();

/** Free-text browse keywords: short, trimmed, at most 12, and never repeated. */
const tagsSchema = z
  .array(z.string().trim().min(1).max(40, "A tag is too long."))
  .max(12, "An episode can carry at most 12 tags.")
  .refine((tags) => new Set(tags).size === tags.length, {
    message: "A tag can only be added once.",
  });

/** A short public lede; optional. */
const descriptionSchema = z.string().trim().min(1).max(4000, "The description is too long.");

/**
 * The authoring payload. `researchItemId`, `title`, and `narrationLanguage` are required; the rest
 * may be omitted and filled while the video is in production. `status` defaults to `draft` — staff
 * may only save a draft or submit for review; publishing is a publisher decision
 * (`reviewEpisodeSchema`).
 */
export const createEpisodeSchema = z.object({
  researchItemId: z.string().trim().min(1, "A source research item is required.").max(200),
  title: z.string().trim().min(1, "Title is required.").max(200, "Title is too long."),
  description: descriptionSchema.optional(),
  narrationLanguage: narrationLanguageSchema,
  accessLevel: accessLevelSchema.default("free"),
  videoProvider: z.string().trim().min(1).max(60).optional(),
  videoReference: z.string().trim().min(1).max(2048).optional(),
  durationSeconds: durationSecondsSchema,
  discipline: z.string().trim().min(1).max(80).optional(),
  notesEn: z.string().trim().min(1).max(20_000).optional(),
  notesBn: z.string().trim().min(1).max(20_000).optional(),
  editorialBrief: z.string().trim().min(1).max(20_000).optional(),
  coverAssetId: z.string().trim().min(1).max(200).optional(),
  tags: tagsSchema.optional(),
  captionTracks: captionTracksSchema.optional(),
  status: authoringStatusSchema.default("draft"),
});

/**
 * The edit payload: every create field is optional, so a PATCH may send a partial change.
 * `updatedAt` is the value the client last read; the service uses it for the concurrency check.
 */
export const updateEpisodeSchema = z.object({
  researchItemId: z.string().trim().min(1).max(200).optional(),
  title: z.string().trim().min(1, "Title is required.").max(200, "Title is too long.").optional(),
  description: descriptionSchema.optional(),
  narrationLanguage: narrationLanguageSchema.optional(),
  accessLevel: accessLevelSchema.optional(),
  videoProvider: z.string().trim().min(1).max(60).optional(),
  videoReference: z.string().trim().min(1).max(2048).optional(),
  durationSeconds: durationSecondsSchema,
  discipline: z.string().trim().min(1).max(80).optional(),
  notesEn: z.string().trim().min(1).max(20_000).optional(),
  notesBn: z.string().trim().min(1).max(20_000).optional(),
  editorialBrief: z.string().trim().min(1).max(20_000).optional(),
  coverAssetId: z.string().trim().min(1).max(200).optional(),
  tags: tagsSchema.optional(),
  captionTracks: captionTracksSchema.optional(),
  status: authoringStatusSchema.optional(),
  updatedAt: z.string().trim().min(1).optional(),
});

/** The publisher review payload. */
export const reviewEpisodeSchema = z.object({
  status: reviewStatusSchema,
  reviewNote: z.string().trim().max(2000, "The review note is too long.").optional(),
  updatedAt: z.string().trim().min(1).optional(),
});

/** The publisher-grant payload. Administrators only; the route passes the raw body here. */
export const grantPublishingPermissionSchema = z.object({
  userId: z.string().trim().min(1, "A userId is required.").max(200, "The userId is too long."),
});

export type CreateEpisodePayload = z.infer<typeof createEpisodeSchema>;
export type UpdateEpisodePayload = z.infer<typeof updateEpisodeSchema>;
export type ReviewEpisodePayload = z.infer<typeof reviewEpisodeSchema>;
export type GrantPublishingPermissionPayload = z.infer<typeof grantPublishingPermissionSchema>;

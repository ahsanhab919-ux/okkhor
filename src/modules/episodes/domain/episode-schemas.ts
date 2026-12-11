import { z } from "zod";

/** The statuses staff may set: save a draft, or submit the episode for review. */
const authoringStatusSchema = z.enum(["draft", "submitted"]);

/** The statuses an administrator may set: claim, publish, or send back. */
const reviewStatusSchema = z.enum(["under_review", "published", "changes_requested"], {
  message: "A review outcome must be under_review, published, or changes_requested.",
});

/**
 * The owned media asset an episode plays. The client supplies only the asset id — never a provider
 * or a free-text reference — so the composition root can verify the asset belongs to the episode's
 * owner before the video link is persisted.
 */
const videoAssetIdSchema = z.string().trim().min(1, "A video asset id is required.").max(200);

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
 * may be omitted and filled while the video is in production. `videoAssetId` is the only video link
 * a client may set — the provider and delivery reference are derived server-side from that owned
 * asset, so a free-text reference can never enter the store. `status` defaults to `draft`; an owner
 * publishes through the publish use case (self-publish or, when their account holds for review, the
 * administrator review path).
 */
export const createEpisodeSchema = z.object({
  researchItemId: z.string().trim().min(1, "A source research item is required.").max(200),
  title: z.string().trim().min(1, "Title is required.").max(200, "Title is too long."),
  description: descriptionSchema.optional(),
  narrationLanguage: narrationLanguageSchema,
  accessLevel: accessLevelSchema.default("free"),
  videoAssetId: videoAssetIdSchema.optional(),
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
  videoAssetId: videoAssetIdSchema.optional(),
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

/**
 * The per-author "hold for review" preference. When `holdForReview` is `true` the author's
 * submissions route to the administrator review queue instead of publishing directly. An
 * administrator sets another author's preference; an author may read their own.
 */
export const publishingPreferenceSchema = z.object({
  holdForReview: z.boolean(),
});

/** The administrator takedown payload: a stated reason is required for the audit trail. */
export const removeEpisodeSchema = z.object({
  reason: z.string().trim().min(1, "A takedown reason is required.").max(2000, "The reason is too long."),
});

export type CreateEpisodePayload = z.infer<typeof createEpisodeSchema>;
export type UpdateEpisodePayload = z.infer<typeof updateEpisodeSchema>;
export type ReviewEpisodePayload = z.infer<typeof reviewEpisodeSchema>;
export type PublishingPreferencePayload = z.infer<typeof publishingPreferenceSchema>;
export type RemoveEpisodePayload = z.infer<typeof removeEpisodeSchema>;

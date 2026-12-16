import { z } from "zod";

/** The statuses an author may set: save a draft, or submit the item for review. */
const authoringStatusSchema = z.enum(["draft", "submitted"]);

/** The statuses an administrator may set: claim, publish, or send back. */
const reviewStatusSchema = z.enum(["under_review", "published", "changes_requested"], {
  message: "A review outcome must be under_review, published, or changes_requested.",
});

const tagsSchema = z
  .array(z.string().trim().min(1).max(50, "A tag is too long."))
  .max(20, "Too many tags.");

/**
 * When supplied, the Bangla summary must be non-empty and within the length cap. It is optional
 * to save (a draft may omit it and store `""`); it becomes required at publish time, enforced by
 * the service's publish invariant and filled by the AI summarization composition when blank.
 */
const summaryBnSchema = z
  .string()
  .trim()
  .min(1, "The Bangla summary cannot be blank.")
  .max(5000, "The Bangla summary is too long.");

const safeSourceUrlSchema = z
  .string()
  .trim()
  .max(2048)
  .refine((value) => {
    if (value.length === 0) {
      return true;
    }

    try {
      const parsed = new URL(value);
      return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
      return false;
    }
  }, "Source URL must use http:// or https://.")
  .optional();

/** Optional editorial notes; trimmed and length-capped. */
const notesSchema = z.string().trim().max(5000, "The notes are too long.").optional();

/** The source-paper citation fields. `paperYear` mirrors the SQL `smallint` check (1–9999). */
const paperAuthorsSchema = z.array(z.string().trim().min(1).max(200)).max(50);
const paperDoiSchema = z.string().trim().max(200).optional();
const paperVenueSchema = z.string().trim().max(300).optional();
const paperYearSchema = z
  .number()
  .int()
  .min(1, "A paper year must be between 1 and 9999.")
  .max(9999, "A paper year must be between 1 and 9999.")
  .optional();
const paperPdfAssetIdSchema = z.string().trim().max(200).optional();
const paperPdfRedistributionAllowedSchema = z.boolean().optional();

/**
 * The authoring payload. `title` and `abstract` are required and non-empty; `summaryBn` may be
 * omitted (stored as `""`) and is filled on submit; `tags` defaults to `[]`, `sourceLanguage`
 * to `en`, and `status` to `draft`. Authors may only save a draft or submit for review —
 * publishing is an administrator decision (`reviewItemSchema`).
 */
export const createItemSchema = z.object({
  title: z.string().trim().min(1, "Title is required.").max(200, "Title is too long."),
  abstract: z.string().trim().min(1, "Abstract is required.").max(5000, "Abstract is too long."),
  summaryBn: summaryBnSchema.default(""),
  sourceLanguage: z.string().trim().min(2).max(20).default("en"),
  tags: tagsSchema.default([]),
  sourceUrl: safeSourceUrlSchema,
  notesEn: notesSchema,
  notesBn: notesSchema,
  paperDoi: paperDoiSchema,
  paperAuthors: paperAuthorsSchema.optional(),
  paperVenue: paperVenueSchema,
  paperYear: paperYearSchema,
  paperPdfAssetId: paperPdfAssetIdSchema,
  paperPdfRedistributionAllowed: paperPdfRedistributionAllowedSchema,
  status: authoringStatusSchema.default("draft"),
});

/**
 * The edit payload: every create field is optional, so a PATCH may send a partial change.
 * `updatedAt` is the value the client last read; the service uses it for the concurrency check.
 */
export const updateItemSchema = z.object({
  title: z.string().trim().min(1, "Title is required.").max(200, "Title is too long.").optional(),
  abstract: z.string().trim().min(1, "Abstract is required.").max(5000, "Abstract is too long.").optional(),
  summaryBn: summaryBnSchema.optional(),
  sourceLanguage: z.string().trim().min(2).max(20).optional(),
  tags: tagsSchema.optional(),
  sourceUrl: safeSourceUrlSchema,
  notesEn: notesSchema,
  notesBn: notesSchema,
  paperDoi: paperDoiSchema,
  paperAuthors: paperAuthorsSchema.optional(),
  paperVenue: paperVenueSchema,
  paperYear: paperYearSchema,
  paperPdfAssetId: paperPdfAssetIdSchema,
  paperPdfRedistributionAllowed: paperPdfRedistributionAllowedSchema,
  status: authoringStatusSchema.optional(),
  updatedAt: z.string().trim().min(1).optional(),
});

/** The administrator review payload. */
export const reviewItemSchema = z.object({
  status: reviewStatusSchema,
  reviewNote: z.string().trim().max(2000, "The review note is too long.").optional(),
  updatedAt: z.string().trim().min(1).optional(),
});

/**
 * The narrow post-publish correction payload. Reuses the create field schemas so a correction is
 * bounded exactly like an authoring edit, but exposes only the fields a publisher may fix.
 */
export const correctNotesSchema = z.object({
  notesEn: notesSchema,
  notesBn: notesSchema,
  paperDoi: paperDoiSchema,
  sourceUrl: safeSourceUrlSchema,
  updatedAt: z.string().trim().min(1).optional(),
});

/**
 * The administrator takedown payload. Applies to any item regardless of status; a stated reason
 * (copyright, abuse, or a policy violation) is required and recorded in the audit ledger.
 */
export const removeItemSchema = z.object({
  reason: z.string().trim().min(1, "A takedown reason is required.").max(2000, "The reason is too long."),
});

export type CreateItemPayload = z.infer<typeof createItemSchema>;
export type UpdateItemPayload = z.infer<typeof updateItemSchema>;
export type ReviewItemPayload = z.infer<typeof reviewItemSchema>;
export type CorrectNotesPayload = z.infer<typeof correctNotesSchema>;
export type RemoveItemPayload = z.infer<typeof removeItemSchema>;

/** The public similar-items query: a required source id and a tightly capped, optional limit. */
export const recommendationQuerySchema = z.object({
  itemId: z
    .string()
    .trim()
    .min(1, "A research item id is required.")
    .max(100, "The research item id is too long."),
  limit: z.coerce
    .number()
    .int()
    .positive("The limit must be a positive integer.")
    .max(20, "Too many recommendations were requested.")
    .optional(),
});

export type RecommendationQueryPayload = z.infer<typeof recommendationQuerySchema>;

import { z } from "zod";

/** The asset kinds an operator may set in the mapping table. */
const assetKindSchema = z.enum(["video", "document", "image", "archive", "other"], {
  message: "An asset kind must be video, document, image, archive, or other.",
});

const tagsSchema = z
  .array(z.string().trim().min(1).max(50, "A tag is too long."))
  .max(20, "Too many tags.");

/**
 * The declared metadata for one file. The application never sees the bytes; it stores this
 * metadata and issues a presigned upload. `sizeBytes` is the client's declared size, reconciled
 * against the stored object at verification time.
 *
 * `sizeBytes` carries a structural ceiling — a terabyte, far above any real upload — so an absurd
 * declaration (a stray extra digit, a hostile payload) is rejected at the boundary. The *real*
 * per-file ceiling is the ingestion policy, which the service enforces separately and can be tuned
 * below this bound.
 */
const MAX_DECLARED_FILE_BYTES = 1_099_511_627_776;

const mediaFileSchema = z.object({
  filename: z.string().trim().min(1, "A file name is required.").max(255, "The file name is too long."),
  contentType: z.string().trim().min(1, "A content type is required.").max(255, "The content type is too long."),
  sizeBytes: z
    .number()
    .int()
    .positive("The file size must be positive.")
    .max(MAX_DECLARED_FILE_BYTES, "The declared file size is implausibly large."),
});

/**
 * The batch-creation payload: a label (optional) and the declared files. The service enforces the
 * per-file size ceiling from the ingestion policy, so the schema only bounds the count and shape.
 */
export const createBatchSchema = z.object({
  label: z.string().trim().min(1).max(200, "The label is too long.").optional(),
  files: z
    .array(mediaFileSchema)
    .min(1, "Select at least one file.")
    .max(200, "A batch can hold at most 200 files."),
});

/** The mapping edit for one asset: its kind and tags, both optional. */
export const updateAssetSchema = z
  .object({
    kind: assetKindSchema.optional(),
    tags: tagsSchema.optional(),
  })
  .refine((value) => value.kind !== undefined || value.tags !== undefined, {
    message: "Provide a kind, tags, or both.",
  });

export type CreateBatchPayload = z.infer<typeof createBatchSchema>;
export type UpdateAssetPayload = z.infer<typeof updateAssetSchema>;

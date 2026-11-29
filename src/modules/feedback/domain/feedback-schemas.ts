import { z } from "zod";

import { DEFAULT_FEEDBACK_CATEGORY } from "@/src/modules/feedback/domain/feedback-config";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * An optional contact email. An empty string is treated as "no email", so the form can submit a
 * blank field; it is validated only when present (mirroring the identity email rule).
 */
const optionalEmailSchema = z
  .string()
  .trim()
  .max(160, "Email must be 160 characters or fewer.")
  .refine((value) => value.length === 0 || EMAIL_PATTERN.test(value), "Enter a valid email address.")
  .transform((value) => (value.length === 0 ? undefined : value));

/**
 * The submit-feedback payload. `message` is required and non-empty; `category` is a closed set
 * defaulting to `general`; `email` is optional context the member may supply
 * (`feedback-slice.md` §6).
 */
export const createFeedbackSchema = z.object({
  category: z
    .enum(["bug", "feature", "general", "accuracy"], {
      message: "A feedback category must be bug, feature, general, or accuracy.",
    })
    .default(DEFAULT_FEEDBACK_CATEGORY),
  message: z.string().trim().min(1, "A message is required.").max(5000, "The message is too long."),
  email: optionalEmailSchema.optional(),
});

export type CreateFeedbackPayload = z.infer<typeof createFeedbackSchema>;

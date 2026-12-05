import { z } from "zod";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * The public institutional-inquiry payload. `email` is required, trimmed and lowercased so the
 * stored value always satisfies the table's `lower(btrim(email))` check.
 */
export const createInstitutionalInquirySchema = z.object({
  email: z
    .string()
    .trim()
    .max(254, "Email must be 254 characters or fewer.")
    .refine((value) => EMAIL_PATTERN.test(value), "Enter a valid institutional email address.")
    .transform((value) => value.toLowerCase()),
});

export type CreateInstitutionalInquiryPayload = z.infer<typeof createInstitutionalInquirySchema>;

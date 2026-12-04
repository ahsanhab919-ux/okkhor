import { z } from "zod";

import { PASSWORD_RESET_CODE_LENGTH } from "@/src/modules/identity/domain/auth-codes";
import { isValidBangladeshPhone, normalizeBangladeshPhone } from "@/src/modules/identity/domain/phone-auth";

const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters.")
  .max(128, "Password must be 128 characters or fewer.")
  .regex(/[A-Za-z]/, "Password must include at least one letter.")
  .regex(/\d/, "Password must include at least one number.");

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * An optional email. An empty string is treated as "no email", so a form or a PATCH can clear the
 * field by sending `""`. It is validated only when present
 * (`password-reset-delivery-slice.md` §5, §6).
 */
const optionalEmailSchema = z
  .string()
  .trim()
  .max(160, "Email must be 160 characters or fewer.")
  .refine((value) => value.length === 0 || EMAIL_PATTERN.test(value), "Enter a valid email address.")
  .transform((value) => (value.length === 0 ? undefined : value));

export const registrationSchema = z.object({
  phoneNumber: z
    .string()
    .min(1)
    .transform(normalizeBangladeshPhone)
    .refine(isValidBangladeshPhone, "Enter a valid Bangladesh mobile number."),
  displayName: z.string().trim().min(2).max(80),
  password: passwordSchema,
  locale: z.string().default("bn-BD"),
  email: optionalEmailSchema.optional(),
});

/**
 * The trusted provisioning schema — the only shape that may carry explicit roles. Not reachable
 * from any route handler; used by seeds and tests (spec §6.2, decision D4).
 */
export const provisionUserSchema = registrationSchema.extend({
  roles: z.array(z.enum(["learner", "scholar", "admin"])).default(["learner"]),
});

export const loginSchema = z.object({
  phoneNumber: z
    .string()
    .min(1)
    .transform(normalizeBangladeshPhone)
    .refine(isValidBangladeshPhone, "Enter a valid Bangladesh mobile number."),
  password: z.string().min(1).max(128),
});

export const passwordResetRequestSchema = z.object({
  phoneNumber: z
    .string()
    .min(1)
    .transform(normalizeBangladeshPhone)
    .refine(isValidBangladeshPhone, "Enter a valid Bangladesh mobile number."),
});

export const passwordResetConfirmSchema = z.object({
  token: z
    .string()
    .trim()
    .regex(
      new RegExp(`^\\d{${PASSWORD_RESET_CODE_LENGTH}}$`),
      `Enter the ${PASSWORD_RESET_CODE_LENGTH}-digit reset code.`,
    ),
  newPassword: passwordSchema,
});

/** The owner-only email edit: a valid address sets it, an empty string clears it. */
export const profileEmailUpdateSchema = z.object({
  email: optionalEmailSchema,
});

const editableDisplayNameSchema = z
  .string()
  .trim()
  .min(2, "Display name must be at least 2 characters.")
  .max(80, "Display name must be 80 characters or fewer.");

/**
 * The owner-only profile edit behind `PATCH /api/auth/profile` (`settings-slice.md` §6): either a
 * display name, an email, or both. Every field is optional but the payload must carry one, and an
 * empty email string still clears the field (so the presence of the key, not its value, is what
 * makes the update partial).
 */
export const profileUpdateSchema = z
  .object({
    displayName: editableDisplayNameSchema.optional(),
    email: optionalEmailSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Provide a display name or an email to update.",
  });

/**
 * The owner-only password change behind `PATCH /api/auth/password`
 * (`security-settings-slice.md` §6.3): the current password to prove possession, and a new password
 * that must satisfy the same policy as registration.
 */
export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password.").max(128),
  newPassword: passwordSchema,
});

export type RegistrationInput = z.infer<typeof registrationSchema>;
/** Public provisioning input: `roles` is optional and defaults to `["learner"]` when omitted. */
export type ProvisionUserInput = z.input<typeof provisionUserSchema>;
/** The validated provisioning shape (post-parse), with `roles` defaulted and `locale` resolved. */
export type ProvisionedUser = z.output<typeof provisionUserSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type PasswordResetRequestInput = z.infer<typeof passwordResetRequestSchema>;
export type PasswordResetConfirmInput = z.infer<typeof passwordResetConfirmSchema>;
export type ProfileEmailUpdateInput = z.infer<typeof profileEmailUpdateSchema>;
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;
export type PasswordChangeInput = z.infer<typeof passwordChangeSchema>;

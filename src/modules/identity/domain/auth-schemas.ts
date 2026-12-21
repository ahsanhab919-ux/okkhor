import { z } from "zod";

import { VERIFICATION_CODE_LENGTH } from "@/src/modules/identity/domain/auth-codes";
import { isValidBangladeshPhone, normalizeBangladeshPhone } from "@/src/modules/identity/domain/phone-auth";

const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters.")
  .max(128, "Password must be 128 characters or fewer.")
  .regex(/[A-Za-z]/, "Password must include at least one letter.")
  .regex(/\d/, "Password must include at least one number.");

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * The required account identifier email (2b §6.1). It is the key every login, reset, and uniqueness
 * check now uses, so it is required wherever the old phone number was. Every address is lowercased
 * at this boundary so `Rahim@Gmail.com` and `rahim@gmail.com` name the same account across
 * registration, sign-in, and password reset.
 */
const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "Enter your email address.")
  .max(160, "Email must be 160 characters or fewer.")
  .regex(EMAIL_PATTERN, "Enter a valid email address.");

/**
 * An optional phone number. An empty string means "no phone", so a form can omit it; a present value
 * is normalized to E.164 and validated (`phone-auth`). Unique when present, never an identifier.
 */
const optionalPhoneSchema = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value === undefined || value.length === 0 ? undefined : normalizeBangladeshPhone(value)))
  .refine(
    (value) => value === undefined || isValidBangladeshPhone(value),
    "Enter a valid Bangladesh mobile number.",
  );

/**
 * An optional email used only by the profile-edit schemas. An empty string is treated as "no value",
 * so a PATCH can clear a soft field. It is validated only when present
 * (`password-reset-delivery-slice.md` §5, §6). Lowercased, like the required `emailSchema`, so an
 * email change can never store a case-variant key.
 */
const optionalEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(160, "Email must be 160 characters or fewer.")
  .refine((value) => value.length === 0 || EMAIL_PATTERN.test(value), "Enter a valid email address.")
  .transform((value) => (value.length === 0 ? undefined : value));

export const registrationSchema = z.object({
  email: emailSchema,
  phoneNumber: optionalPhoneSchema,
  displayName: z.string().trim().min(2).max(80),
  password: passwordSchema,
  locale: z.string().default("bn-BD"),
});

/**
 * The trusted provisioning schema — the only shape that may carry explicit roles. Not reachable from
 * any route handler; used by seeds and tests (spec §6.2, decision D4). A staff account (spec §3.1)
 * carries no member role and must pair its tier — the `staffAccountSchema` invariant, applied here —
 * while both fields default to the member shape so every existing seed keeps working.
 */
export const provisionUserSchema = registrationSchema
  .extend({
    roles: z.array(z.enum(["learner", "scholar"])).default(["learner"]),
    accountKind: z.enum(["member", "staff"]).default("member"),
    staffTier: z.enum(["owner", "admin"]).nullable().default(null),
  })
  .refine((value) => (value.accountKind === "staff") === (value.staffTier !== null), {
    message: "A staff account must carry a staff tier, and a member account must not.",
    path: ["staffTier"],
  });

/** The member/staff pairing invariant of spec §3.1, applied to a user row. */
export const staffAccountSchema = z
  .object({
    accountKind: z.enum(["member", "staff"]),
    staffTier: z.enum(["owner", "admin"]).nullable(),
    roles: z.array(z.enum(["learner", "scholar"])),
  })
  .refine((value) => (value.accountKind === "staff") === (value.staffTier !== null), {
    message: "A staff account must carry a staff tier, and a member account must not.",
    path: ["staffTier"],
  });

/**
 * The access-token claim set as it arrives from the verifier (spec §3.7). An absent `aud` reads as
 * `member`, which is what lets a token minted before the deploy keep working (§7, graceful window).
 */
export const accessClaimsSchema = z
  .object({
    sub: z.string().min(1),
    sessionId: z.string().min(1),
    phoneNumber: z.string().optional(),
    emailVerified: z.boolean(),
    aud: z.enum(["member", "staff"]).default("member"),
    staffTier: z.enum(["owner", "admin"]).optional(),
    scopes: z.array(z.string()).optional(),
    roles: z.array(z.enum(["learner", "scholar"])).optional(),
    type: z.literal("access"),
  })
  .transform((value) =>
    value.aud === "staff"
      ? {
          ...value,
          aud: "staff" as const,
          staffTier: value.staffTier ?? "admin",
          scopes: value.scopes ?? [],
        }
      : { ...value, aud: "member" as const, roles: value.roles ?? ["learner"] },
  );

export type ParsedLoginIdentifier =
  | { kind: "email"; value: string }
  | { kind: "phone"; value: string };

/**
 * Parses a sign-in identifier: either an email address (trimmed + lowercased) or a Bangladesh
 * mobile number normalized to E.164 (`+8801XXXXXXXXX`).
 */
export function parseLoginIdentifier(raw: string): ParsedLoginIdentifier | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  const lower = trimmed.toLowerCase();
  if (lower.length <= 160 && EMAIL_PATTERN.test(lower)) {
    return { kind: "email", value: lower };
  }

  const normalizedPhone = normalizeBangladeshPhone(trimmed);
  if (isValidBangladeshPhone(normalizedPhone)) {
    return { kind: "phone", value: normalizedPhone };
  }

  return null;
}

const loginIdentifierSchema = z
  .string()
  .trim()
  .min(1, "Enter your email address or mobile number.")
  .max(160, "Identifier must be 160 characters or fewer.")
  .transform((value, ctx): ParsedLoginIdentifier => {
    const parsed = parseLoginIdentifier(value);
    if (!parsed) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Enter a valid email address or mobile number.",
      });
      return z.NEVER;
    }
    return parsed;
  });

export const loginSchema = z
  .object({
    email: z.string().optional(),
    identifier: z.string().optional(),
    password: z.string().min(1).max(128),
    // The portal the credential is being presented to (spec §4.1). Absent on every member request, so
    // `undefined` stays legal and means `member`; the route maps anything but `admin` to `member`.
    portal: z.enum(["member", "admin"]).optional(),
    rememberMe: z.boolean().optional(),
  })
  .transform((value, ctx) => {
    const raw =
      typeof value.identifier === "string" && value.identifier.trim().length > 0
        ? value.identifier
        : value.email;

    if (typeof raw !== "string" || raw.trim().length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [value.identifier !== undefined ? "identifier" : "email"],
        message: "Enter your email address or mobile number.",
      });
      return z.NEVER;
    }

    const parsed = parseLoginIdentifier(raw);
    if (!parsed) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [value.identifier !== undefined ? "identifier" : "email"],
        message: "Enter a valid email address or mobile number.",
      });
      return z.NEVER;
    }

    return {
      identifier: parsed,
      email: parsed.kind === "email" ? parsed.value : undefined,
      phoneNumber: parsed.kind === "phone" ? parsed.value : undefined,
      password: value.password,
      portal: value.portal,
      rememberMe: value.rememberMe ?? true,
    };
  });

export const loginCodeRequestSchema = z.object({
  identifier: loginIdentifierSchema,
});

export const loginCodeConfirmSchema = z.object({
  identifier: loginIdentifierSchema,
  code: z
    .string()
    .trim()
    .regex(
      new RegExp(`^\\d{${VERIFICATION_CODE_LENGTH}}$`),
      `Enter the ${VERIFICATION_CODE_LENGTH}-digit sign-in code.`,
    ),
  rememberMe: z.boolean().optional().default(true),
});

export const passwordResetRequestSchema = z.object({
  email: emailSchema,
});

/**
 * The reset confirm behind `POST /api/auth/password-reset/confirm`. The account is named by the
 * `email` the member submitted, so the code is only ever matched against *that* account's own
 * active reset code — the confirm is session-less, so without the address a submitted code would be
 * matchable against any account's code (the cross-account collision this closes). The address is
 * validated with the same `emailSchema` the request uses, so the two ends agree on the account key.
 */
export const passwordResetConfirmSchema = z.object({
  email: emailSchema,
  token: z
    .string()
    .trim()
    .regex(
      new RegExp(`^\\d{${VERIFICATION_CODE_LENGTH}}$`),
      `Enter the ${VERIFICATION_CODE_LENGTH}-digit reset code.`,
    ),
  newPassword: passwordSchema,
});

/**
 * The email-verification entry behind `POST /api/auth/verify-email/confirm` (2b §6.3, §6.7): the
 * 6-digit code the member typed. The account comes from the session, never the body.
 */
export const emailVerificationConfirmSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(
      new RegExp(`^\\d{${VERIFICATION_CODE_LENGTH}}$`),
      `Enter the ${VERIFICATION_CODE_LENGTH}-digit verification code.`,
    ),
});

/**
 * The required phone capture behind `POST /api/auth/verify-phone` (2c §6.1): the required variant of
 * `optionalPhoneSchema`, so an empty or malformed number is refused with `AUTH_VALIDATION_FAILED`
 * rather than treated as "no phone".
 */
export const phoneEnrollmentSchema = z.object({
  phoneNumber: z
    .string()
    .trim()
    .min(1, "Enter your mobile number.")
    .transform((value) => normalizeBangladeshPhone(value))
    .refine((value) => isValidBangladeshPhone(value), "Enter a valid Bangladesh mobile number."),
});

/**
 * The phone-verification confirm behind `POST /api/auth/verify-phone/confirm` (2c §6.1): the 6-digit
 * code the member typed. The account comes from the session, never the body.
 */
export const phoneVerificationConfirmSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(
      new RegExp(`^\\d{${VERIFICATION_CODE_LENGTH}}$`),
      `Enter the ${VERIFICATION_CODE_LENGTH}-digit verification code.`,
    ),
});

/**
 * The step-up confirm behind `POST /api/auth/login/step-up` (2d §6.5): the 6-digit `login_stepup` code.
 * The account comes from the signed step-up handle, never the body.
 */
export const loginStepUpConfirmSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(
      new RegExp(`^\\d{${VERIFICATION_CODE_LENGTH}}$`),
      `Enter the ${VERIFICATION_CODE_LENGTH}-digit verification code.`,
    ),
});

/**
 * The admin TOTP confirm behind `POST /api/auth/admin/totp` and `POST /api/auth/admin/totp/enroll`
 * (WP-C, C2): the current authenticator code. The account comes from the signed admin TOTP handle,
 * never the body.
 */
export const adminTotpCodeSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(new RegExp(`^\\d{6}$`), "Enter the 6-digit authenticator code."),
});

/**
 * The admin recovery redeem behind `POST /api/auth/admin/recovery` (WP-C, C12): a formatted
 * `XXXXX-XXXXX` code, normalized (uppercase, non-alphanumerics stripped) before it is hashed and
 * compared, so `abcde-fghij` and `ABCDE FGHIJ` redeem identically.
 */
export const adminRecoveryCodeSchema = z.object({
  code: z
    .string()
    .trim()
    .min(6, "Enter a recovery code.")
    .max(32, "Enter a recovery code."),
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
 * The owner-only profile edit behind `PATCH /api/auth/profile` (`settings-slice.md` §6): a display
 * name, a bio, an email, or any combination. Every field is optional but the payload must carry one,
 * and an empty email string still carries the key (so the presence of the key, not its value, decides
 * whether the email branch runs). The bio is public and capped at 280 characters (`WP4 §6`).
 */
export const profileUpdateSchema = z
  .object({
    displayName: editableDisplayNameSchema.optional(),
    bio: z.string().trim().max(280, "Bio must be 280 characters or fewer.").optional(),
    email: optionalEmailSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Provide a display name, a bio, or an email to update.",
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

export const ownerSignInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password.").max(128),
});

export const ownerTotpConfirmSchema = z
  .object({
    code: z.string().trim().max(16).optional(),
    recoveryCode: z.string().trim().max(32).optional(),
  })
  .refine(
    (value) =>
      (typeof value.code === "string" && value.code.length > 0) ||
      (typeof value.recoveryCode === "string" && value.recoveryCode.length > 0),
    { message: "Enter an authenticator code or recovery code." },
  );

export const ownerTotpEnrollSchema = z.object({
  code: z.string().trim().min(1, "Enter the 6-digit authenticator code.").max(16),
});

export const inviteStaffSchema = z.object({
  email: emailSchema,
  displayName: editableDisplayNameSchema,
  temporaryPassword: passwordSchema,
  freshTotp: z.string(),
  scopes: z.array(z.string()).optional(),
});

export const deactivateStaffSchema = z.object({
  userId: z.string().trim().min(1, "Target user id is required."),
  freshTotp: z.string(),
});

/** Public registration input: `phoneNumber` is optional, so `z.input` (not the parsed output). */
export type RegistrationInput = z.input<typeof registrationSchema>;
/** The validated registration shape (post-parse), with `locale` resolved and `phoneNumber` normalized. */
export type RegisteredUser = z.output<typeof registrationSchema>;
/** Public provisioning input: `roles` is optional and defaults to `["learner"]` when omitted. */
export type ProvisionUserInput = z.input<typeof provisionUserSchema>;
/** The validated provisioning shape (post-parse), with `roles` defaulted and `locale` resolved. */
export type ProvisionedUser = z.output<typeof provisionUserSchema>;
export type LoginInput = z.input<typeof loginSchema>;
export type LoginCodeRequestInput = z.input<typeof loginCodeRequestSchema>;
export type LoginCodeConfirmInput = z.input<typeof loginCodeConfirmSchema>;
export type PasswordResetRequestInput = z.infer<typeof passwordResetRequestSchema>;
export type PasswordResetConfirmInput = z.infer<typeof passwordResetConfirmSchema>;
export type EmailVerificationConfirmInput = z.infer<typeof emailVerificationConfirmSchema>;
export type ProfileEmailUpdateInput = z.infer<typeof profileEmailUpdateSchema>;
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;
export type PasswordChangeInput = z.infer<typeof passwordChangeSchema>;
export type PhoneEnrollmentInput = z.infer<typeof phoneEnrollmentSchema>;
export type PhoneVerificationConfirmInput = z.infer<typeof phoneVerificationConfirmSchema>;
export type LoginStepUpConfirmInput = z.infer<typeof loginStepUpConfirmSchema>;
export type AdminTotpCodeInput = z.infer<typeof adminTotpCodeSchema>;
export type AdminRecoveryCodeInput = z.infer<typeof adminRecoveryCodeSchema>;

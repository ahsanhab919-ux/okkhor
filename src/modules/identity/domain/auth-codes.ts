import { randomInt } from "node:crypto";

/**
 * The verification-code length. A 6-digit numeric code is typeable on a feature phone, unlike the
 * 48-character hex token it replaced. Its short space is safe because a code is single-use,
 * time-boxed, purpose-scoped, and every confirm endpoint is rate-limited
 * (`2026-12-04-identity-hardening-2b-design.md` §6.2).
 */
export const VERIFICATION_CODE_LENGTH = 6;

/**
 * The purposes a verification code may serve. One table backs every purpose (2b §6.2):
 * `email_verify` and `password_reset` land in 2b; `phone_verify` (2c) and `login_stepup` (2d) are the
 * purposes later sub-phases consume.
 */
export type VerificationCodePurpose =
  | "email_verify"
  | "phone_verify"
  | "login_stepup"
  | "login_code"
  | "password_reset";

/**
 * Generates a cryptographically secure numeric code, zero-padded to a fixed length so every code is
 * exactly `VERIFICATION_CODE_LENGTH` digits (for example `"007123"`).
 */
export function generateVerificationCode(): string {
  const exclusiveMax = 10 ** VERIFICATION_CODE_LENGTH;

  return randomInt(0, exclusiveMax).toString().padStart(VERIFICATION_CODE_LENGTH, "0");
}

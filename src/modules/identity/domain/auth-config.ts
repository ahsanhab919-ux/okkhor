export const ACCESS_TOKEN_COOKIE = "okkhor_access";
export const REFRESH_TOKEN_COOKIE = "okkhor_refresh";

export const ACCESS_TOKEN_MAX_AGE_SECONDS = 60 * 15;
export const REFRESH_TOKEN_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;
export const PASSWORD_RESET_MAX_AGE_SECONDS = 60 * 15;
export const PASSWORD_RESET_RESEND_COOLDOWN_SECONDS = 60;
export const EMAIL_VERIFICATION_MAX_AGE_SECONDS = 60 * 15;
export const EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS = 60;
export const PHONE_VERIFICATION_MAX_AGE_SECONDS = 60 * 15;
export const PHONE_VERIFICATION_RESEND_COOLDOWN_SECONDS = 60;

export const DEVICE_TOKEN_COOKIE = "okkhor_device";
export const STEPUP_TOKEN_COOKIE = "okkhor_stepup";
export const DEVICE_TOKEN_MAX_AGE_SECONDS = 60 * 60 * 24 * 180;
export const LOGIN_STEPUP_MAX_AGE_SECONDS = 600;
export const LOGIN_STEPUP_RESEND_COOLDOWN_SECONDS = 60;

/**
 * The admin second factor (WP-C, decision C8): a dedicated handle cookie and JWT type, separate from
 * the member `okkhor_stepup`, so an admin handle cannot be redeemed at the member step-up endpoint and
 * vice-versa. The handle lifetime matches the member step-up window, and five wrong codes burn it.
 */
export const ADMIN_TOTP_TOKEN_COOKIE = "okkhor_admin_totp";
export const ADMIN_TOTP_MAX_AGE_SECONDS = 600;
export const ADMIN_TOTP_MAX_FAILED_ATTEMPTS = 5;
/** How many single-use recovery codes enrolment mints (decision C6). */
export const ADMIN_RECOVERY_CODE_COUNT = 10;

function readPositiveInt(name: string, fallback: number): number {
  const parsed = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/** Cap on a member's live session families; an account holding `admin` uses the smaller admin cap. */
export const MAX_ACTIVE_SESSIONS = readPositiveInt("AUTH_MAX_ACTIVE_SESSIONS", 10);
export const MAX_ACTIVE_SESSIONS_ADMIN = readPositiveInt("AUTH_MAX_ACTIVE_SESSIONS_ADMIN", 5);
export const MAX_REMEMBERED_DEVICES = 20;

const MIN_PRODUCTION_SECRET_LENGTH = 32;

/**
 * The JWT signing secret. There is no development fallback: a constant in the repository would let
 * anyone forge a token against a deployed instance (audit L13, spec §6.7). Every environment must
 * configure `AUTH_JWT_SECRET`; local development sets it in `.env.local`.
 */
export function getAuthSecret() {
  const configured = process.env.AUTH_JWT_SECRET?.trim();

  if (!configured) {
    throw new Error(
      "AUTH_JWT_SECRET is required. Set it in the environment (for local development, add it to .env.local).",
    );
  }

  if (process.env.NODE_ENV === "production" && configured.length < MIN_PRODUCTION_SECRET_LENGTH) {
    throw new Error(
      `AUTH_JWT_SECRET must be at least ${MIN_PRODUCTION_SECRET_LENGTH} characters in production.`,
    );
  }

  return configured;
}

export function getAuthSecretKey(): Uint8Array {
  return new TextEncoder().encode(getAuthSecret());
}

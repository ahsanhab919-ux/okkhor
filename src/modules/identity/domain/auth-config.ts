export const ACCESS_TOKEN_COOKIE = "okkhor_access";
export const REFRESH_TOKEN_COOKIE = "okkhor_refresh";

export const ACCESS_TOKEN_MAX_AGE_SECONDS = 60 * 15;
export const REFRESH_TOKEN_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;
export const PASSWORD_RESET_MAX_AGE_SECONDS = 60 * 15;
export const EMAIL_VERIFICATION_MAX_AGE_SECONDS = 60 * 15;
export const EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS = 60;
export const PHONE_VERIFICATION_MAX_AGE_SECONDS = 60 * 15;
export const PHONE_VERIFICATION_RESEND_COOLDOWN_SECONDS = 60;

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

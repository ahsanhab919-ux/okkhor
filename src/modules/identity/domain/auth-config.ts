export const ACCESS_TOKEN_COOKIE = "okkhor_access";
export const REFRESH_TOKEN_COOKIE = "okkhor_refresh";

export const ACCESS_TOKEN_MAX_AGE_SECONDS = 60 * 15;
export const REFRESH_TOKEN_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;
export const PASSWORD_RESET_MAX_AGE_SECONDS = 60 * 15;

const FALLBACK_JWT_SECRET = "okkhor-dev-secret-change-me-before-production";
const MIN_PRODUCTION_SECRET_LENGTH = 32;

export function getAuthSecret() {
  const configured = process.env.AUTH_JWT_SECRET?.trim();

  if (configured) {
    if (process.env.NODE_ENV === "production" && configured.length < MIN_PRODUCTION_SECRET_LENGTH) {
      throw new Error(
        `AUTH_JWT_SECRET must be at least ${MIN_PRODUCTION_SECRET_LENGTH} characters in production.`,
      );
    }

    return configured;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH_JWT_SECRET is required in production.");
  }

  return FALLBACK_JWT_SECRET;
}

export function getAuthSecretKey(): Uint8Array {
  return new TextEncoder().encode(getAuthSecret());
}

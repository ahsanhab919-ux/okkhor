import { SESSION_COOKIE_NAME } from "@/src/modules/platform/domain/session-cookie";

/**
 * The access token cookie. Its name is the shared `SESSION_COOKIE_NAME` the page edge also detects, so
 * the Worker routes a signed-in request to origin rather than serving the cached anonymous artifact
 * (`cacheable-public-surface.md` §7.2) — the two sides read one constant and cannot drift apart.
 */
export const ACCESS_TOKEN_COOKIE = SESSION_COOKIE_NAME;
export const REFRESH_TOKEN_COOKIE = "okkhor_refresh";

export const ACCESS_TOKEN_MAX_AGE_SECONDS = 60 * 15;
export const REFRESH_TOKEN_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;
export const PASSWORD_RESET_MAX_AGE_SECONDS = 60 * 15;
export const PASSWORD_RESET_RESEND_COOLDOWN_SECONDS = 60;
/**
 * How many failed `password_reset` confirms an account may submit before its active reset code is
 * burned and a fresh request is required. The coarse per-client `passwordResetConfirm` rate limit is
 * the outer floor; this per-account burn-down is the inner one, so an attacker cannot keep grinding
 * the 6-digit space against a single account inside the code's validity. Configurable because the
 * tolerance is a policy choice (`auth-rate-limit.recordPasswordResetFailure`).
 */
export const PASSWORD_RESET_MAX_FAILED_ATTEMPTS = readPositiveInt(
  "AUTH_PASSWORD_RESET_MAX_FAILED_ATTEMPTS",
  5,
);
export const EMAIL_VERIFICATION_MAX_AGE_SECONDS = 60 * 15;
export const EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS = 60;
export const PHONE_VERIFICATION_MAX_AGE_SECONDS = 60 * 15;
export const PHONE_VERIFICATION_RESEND_COOLDOWN_SECONDS = 60;

export const DEVICE_TOKEN_COOKIE = "okkhor_device";
export const STEPUP_TOKEN_COOKIE = "okkhor_stepup";
export const DEVICE_TOKEN_MAX_AGE_SECONDS = 60 * 60 * 24 * 180;
export const LOGIN_STEPUP_MAX_AGE_SECONDS = 600;
export const LOGIN_STEPUP_RESEND_COOLDOWN_SECONDS = 60;
export const LOGIN_CODE_MAX_AGE_SECONDS = 600;
export const LOGIN_CODE_RESEND_COOLDOWN_SECONDS = 60;
export const LOGIN_CODE_MAX_FAILED_ATTEMPTS = readPositiveInt("AUTH_LOGIN_CODE_MAX_FAILED_ATTEMPTS", 5);

/**
 * The one-shot marker the edge writes when it routes a document navigation through the silent
 * refresh hop (`session-refresh-filter.ts`). Without it an access token the edge keeps rejecting
 * would send the browser round the hop forever; with it, each navigation may refresh at most once.
 * The window is only as long as the hop itself — the round trip is two requests, not two minutes.
 */
export const AUTH_HOP_COOKIE = "okkhor_auth_hop";
export const AUTH_HOP_MAX_AGE_SECONDS = 30;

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

/**
 * The owner cookie class (spec §4.3). Distinct names, not a distinct path, so a member and an owner
 * session can never be swapped by rewriting a `Path`. The refresh and the second-factor handle stay
 * narrowed to `/api/auth`; the access cookie is scoped `/` because the page components read it — the
 * same split `setAuthCookies` uses, and the reason spec §4.3's "both `/api/auth`" is applied to the
 * refresh and TOTP handles only.
 */
export const OWNER_ACCESS_TOKEN_COOKIE = "okkhor_owner_access";
export const OWNER_REFRESH_TOKEN_COOKIE = "okkhor_owner_refresh";
export const OWNER_TOTP_TOKEN_COOKIE = "okkhor_owner_totp";

/** The owner's shorter lifetimes (spec §4.4), versus 900 / 604800 for members and admins. */
export const OWNER_ACCESS_TOKEN_MAX_AGE_SECONDS = readPositiveInt("AUTH_OWNER_ACCESS_TTL_SECONDS", 600);
export const OWNER_REFRESH_TOKEN_MAX_AGE_SECONDS = readPositiveInt("AUTH_OWNER_REFRESH_TTL_SECONDS", 43200);

/** Concurrent owner sessions (spec §4.4): two, versus five for an admin and ten for a member. */
export const MAX_ACTIVE_SESSIONS_OWNER = readPositiveInt("AUTH_MAX_ACTIVE_SESSIONS_OWNER", 2);

function readPositiveInt(name: string, fallback: number): number {
  const parsed = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * Development-only admin TOTP bypass. When `ADMIN_TOTP_BYPASS` is truthy and the process is not
 * running in production, an administrator with a valid password is signed in without the
 * authenticator step, so a local session never needs a paired device. The `NODE_ENV` check runs
 * first, so production ignores the flag outright and a leaked local env file cannot weaken a
 * deployed instance.
 */
export function isAdminTotpBypassEnabled(): boolean {
  if (process.env.NODE_ENV === "production") {
    return false;
  }

  const flag = process.env.ADMIN_TOTP_BYPASS?.trim().toLowerCase();
  return flag === "1" || flag === "true" || flag === "yes" || flag === "on";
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

const secretKeyCache = new Map<string, Promise<CryptoKey>>();

/**
 * The HMAC secret as a realm-safe `CryptoKey`. jose v6 recognises a symmetric key with
 * `key instanceof Uint8Array`, which is false for a `Uint8Array` minted in another realm — the jsdom
 * test environment hits exactly that and rejects an otherwise valid key. Importing the raw secret
 * through Web Crypto (present on both the Node origin and the Edge runtime) yields a `CryptoKey` jose
 * brands reliably. Keys are cached per secret value, so a rotated secret is never served stale.
 */
export function getAuthSecretKey(): Promise<CryptoKey> {
  const secret = getAuthSecret();
  let key = secretKeyCache.get(secret);

  if (!key) {
    key = crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign", "verify"],
    );
    secretKeyCache.set(secret, key);
  }

  return key;
}

/** The default signing algorithm; HS256 keeps every current deployment byte-identical until cutover. */
const DEFAULT_AUTH_ALGORITHM = "HS256";

/**
 * The access-token signing algorithm (hybrid spec D2). `EdDSA` selects the asymmetric path the edge can
 * verify from a public key; anything else keeps today's symmetric HS256 behaviour.
 */
export function getAuthSigningAlgorithm(): "HS256" | "EdDSA" {
  return process.env.AUTH_JWT_ALG?.trim().toUpperCase() === "EDDSA" ? "EdDSA" : DEFAULT_AUTH_ALGORITHM;
}

/**
 * The token issuer (`iss`) every minted JWT carries and every verify path asserts (backend-audit F-4).
 * Pinning the issuer means a token minted by a different authority — another service or environment
 * that happens to share the signing secret — is rejected rather than accepted as one of ours.
 * Configurable so a future split sets a distinct `AUTH_JWT_ISSUER` per service; a single-process
 * deployment keeps the one platform default.
 */
export function getAuthIssuer(): string {
  return process.env.AUTH_JWT_ISSUER?.trim() || "okkhor";
}

/**
 * The Ed25519 private key (PKCS8 PEM) that signs access tokens. Origin-only: it is never shipped to the
 * Worker, which receives only the public JWKS.
 */
export function getAuthSigningPrivateKey(): string {
  const configured = process.env.AUTH_JWT_PRIVATE_KEY?.trim();

  if (!configured) {
    throw new Error("AUTH_JWT_PRIVATE_KEY is required when AUTH_JWT_ALG=EdDSA.");
  }

  return configured;
}

/**
 * The Ed25519 public key (SPKI PEM) the origin verifies access tokens with. Supplied directly rather
 * than derived from the private key so the Edge-runtime middleware never imports `node:crypto`.
 */
export function getAuthPublicKey(): string {
  const configured = process.env.AUTH_JWT_PUBLIC_KEY?.trim();

  if (!configured) {
    throw new Error("AUTH_JWT_PUBLIC_KEY is required when AUTH_JWT_ALG=EdDSA.");
  }

  return configured;
}

/** The public JWKS url the edge consumes; unset at the origin, which uses the local public key. */
export function getAuthJwksUrl(): string | undefined {
  return process.env.AUTH_JWT_JWKS_URL?.trim() || undefined;
}

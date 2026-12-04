import { createHash } from "node:crypto";

import {
  EMAIL_VERIFICATION_MAX_AGE_SECONDS,
  EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS,
  PASSWORD_RESET_MAX_AGE_SECONDS,
  PHONE_VERIFICATION_MAX_AGE_SECONDS,
  PHONE_VERIFICATION_RESEND_COOLDOWN_SECONDS,
} from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { getEphemeralStore } from "@/src/modules/platform/infrastructure/ephemeral-store";

/**
 * Auth rate limiting is the first workload on the ADR-005 ephemeral boundary.
 * Counters live in Redis when it is configured and fall back to memory otherwise.
 * Windows and namespacing are documented in docs/configuration.md.
 *
 * `onStoreFailure` narrows ADR-005's blanket "degrade" for the authentication surface (audit L5): a
 * store outage must not remove the throttle on credential operations. Only `refresh` keeps degrading.
 */
export const AUTH_RATE_LIMITS = {
  login: { keyPrefix: "okkhor:ratelimit:auth:login", limit: 10, windowSeconds: 300, onStoreFailure: "fail-closed" },
  loginAccount: { keyPrefix: "okkhor:ratelimit:auth:login-account", limit: 10, windowSeconds: 300, onStoreFailure: "fail-closed" },
  register: { keyPrefix: "okkhor:ratelimit:auth:register", limit: 5, windowSeconds: 3600, onStoreFailure: "fail-closed" },
  passwordChange: {
    keyPrefix: "okkhor:ratelimit:auth:password-change",
    limit: 5,
    windowSeconds: 900,
    onStoreFailure: "fail-closed",
  },
  refresh: { keyPrefix: "okkhor:ratelimit:auth:refresh", limit: 30, windowSeconds: 300, onStoreFailure: "degrade" },
  passwordResetRequest: {
    keyPrefix: "okkhor:ratelimit:auth:password-reset",
    limit: 5,
    windowSeconds: 3600,
    onStoreFailure: "fail-closed",
  },
  // The short 6-digit reset code needs a brute-force floor; the window matches the code lifetime
  // (PASSWORD_RESET_MAX_AGE_SECONDS), so a code cannot be exhausted inside its validity
  // (`password-reset-delivery-slice.md` §7, §9).
  passwordResetConfirm: {
    keyPrefix: "okkhor:ratelimit:auth:password-reset-confirm",
    limit: 10,
    windowSeconds: PASSWORD_RESET_MAX_AGE_SECONDS,
    onStoreFailure: "fail-closed",
  },
  // The resend window is the cooldown itself, so a member cannot spam new codes for one address.
  emailVerifyRequest: {
    keyPrefix: "okkhor:ratelimit:auth:email-verify-request",
    limit: 5,
    windowSeconds: EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS,
    onStoreFailure: "fail-closed",
  },
  // The short 6-digit code needs a brute-force floor; the window matches the code lifetime, so a code
  // cannot be exhausted inside its validity (`password-reset-delivery-slice.md` §7, §9).
  emailVerifyConfirm: {
    keyPrefix: "okkhor:ratelimit:auth:email-verify-confirm",
    limit: 10,
    windowSeconds: EMAIL_VERIFICATION_MAX_AGE_SECONDS,
    onStoreFailure: "fail-closed",
  },
  // The resend window is the cooldown itself, so a member cannot spam new codes for one number.
  phoneVerifyRequest: {
    keyPrefix: "okkhor:ratelimit:auth:phone-verify-request",
    limit: 5,
    windowSeconds: PHONE_VERIFICATION_RESEND_COOLDOWN_SECONDS,
    onStoreFailure: "fail-closed",
  },
  // The short 6-digit code needs a brute-force floor; the window matches the code lifetime, so a code
  // cannot be exhausted inside its validity (2c §6.2, §6.3).
  phoneVerifyConfirm: {
    keyPrefix: "okkhor:ratelimit:auth:phone-verify-confirm",
    limit: 10,
    windowSeconds: PHONE_VERIFICATION_MAX_AGE_SECONDS,
    onStoreFailure: "fail-closed",
  },
} as const;

export type AuthRateLimitScope = keyof typeof AUTH_RATE_LIMITS;

/**
 * Identifiers are hashed before they reach a key, so raw personal values such as a
 * client address never appear in the keyspace or in logs (ADR-005 security impact).
 */
function buildKey(keyPrefix: string, identifier: string) {
  const digest = createHash("sha256").update(identifier).digest("hex");

  return `${keyPrefix}:${digest}`;
}

const AUTH_STORE_FAILURE_MESSAGE = "Authentication is temporarily unavailable. Please try again later.";

/**
 * Counts one attempt for the scope and throws a 429 when the window budget is spent.
 * When the ephemeral store is unreachable, a `fail-closed` scope refuses the request (audit L5); a
 * `degrade` scope is allowed through, per ADR-005.
 */
export async function enforceAuthRateLimit(scope: AuthRateLimitScope, identifier: string) {
  const rule = AUTH_RATE_LIMITS[scope];

  let count: number;

  try {
    count = await getEphemeralStore().increment(buildKey(rule.keyPrefix, identifier), rule.windowSeconds);
  } catch (error) {
    if (rule.onStoreFailure === "fail-closed") {
      console.error(`[auth] Rate-limit store unavailable for the ${scope} scope.`, error);

      throw new AuthError(AUTH_STORE_FAILURE_MESSAGE, "AUTH_RATE_LIMITED", 429);
    }

    return;
  }

  if (count > rule.limit) {
    throw new AuthError("Too many attempts. Please try again later.", "AUTH_RATE_LIMITED", 429);
  }
}

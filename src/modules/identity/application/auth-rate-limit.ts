import { createHash } from "node:crypto";

import {
  ADMIN_TOTP_MAX_AGE_SECONDS,
  ADMIN_TOTP_MAX_FAILED_ATTEMPTS,
  EMAIL_VERIFICATION_MAX_AGE_SECONDS,
  EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS,
  LOGIN_CODE_MAX_AGE_SECONDS,
  LOGIN_CODE_MAX_FAILED_ATTEMPTS,
  LOGIN_STEPUP_MAX_AGE_SECONDS,
  LOGIN_STEPUP_RESEND_COOLDOWN_SECONDS,
  PASSWORD_RESET_MAX_AGE_SECONDS,
  PASSWORD_RESET_MAX_FAILED_ATTEMPTS,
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
 * store outage must never remove the throttle on credential or token operations, so every scope here
 * is `fail-closed`.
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
  // 2d flips the last `degrade` scope to `fail-closed` (audit L5): an outage must not lift the
  // token-endpoint throttle. Task 9 keys it by session, so the budget is 60/5 min.
  refresh: { keyPrefix: "okkhor:ratelimit:auth:refresh", limit: 60, windowSeconds: 300, onStoreFailure: "fail-closed" },
  // The request window is the resend cooldown, so a member cannot spam codes for one account while an
  // unknown device is trying to sign in (2d spec §6.5, §6.7).
  loginStepUpRequest: {
    keyPrefix: "okkhor:ratelimit:auth:login-stepup-request",
    limit: 5,
    windowSeconds: LOGIN_STEPUP_RESEND_COOLDOWN_SECONDS,
    onStoreFailure: "fail-closed",
  },
  // The short 6-digit step-up code needs a brute-force floor; the window matches the handle lifetime
  // (LOGIN_STEPUP_MAX_AGE_SECONDS) so the code cannot be exhausted inside its validity.
  loginStepUpConfirm: {
    keyPrefix: "okkhor:ratelimit:auth:login-stepup-confirm",
    limit: 10,
    windowSeconds: LOGIN_STEPUP_MAX_AGE_SECONDS,
    onStoreFailure: "fail-closed",
  },
  loginCodeRequest: {
    keyPrefix: "okkhor:ratelimit:auth:login-code-request",
    limit: 5,
    windowSeconds: 300,
    onStoreFailure: "fail-closed",
  },
  loginCodeAccount: {
    keyPrefix: "okkhor:ratelimit:auth:login-code-account",
    limit: 5,
    windowSeconds: 300,
    onStoreFailure: "fail-closed",
  },
  loginCodeConfirm: {
    keyPrefix: "okkhor:ratelimit:auth:login-code-confirm",
    limit: 10,
    windowSeconds: LOGIN_CODE_MAX_AGE_SECONDS,
    onStoreFailure: "fail-closed",
  },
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
  // The admin TOTP factor (WP-C, C11): the three confirms share the same coarse per-client floor as
  // the member step-up — 10 attempts per handle lifetime — so a 6-digit code cannot be exhausted
  // inside its validity. `recordAdminTotpFailure` is the per-handle burn counter beneath this.
  adminTotpConfirm: {
    keyPrefix: "okkhor:ratelimit:auth:admin-totp-confirm",
    limit: 10,
    windowSeconds: ADMIN_TOTP_MAX_AGE_SECONDS,
    onStoreFailure: "fail-closed",
  },
  adminTotpEnroll: {
    keyPrefix: "okkhor:ratelimit:auth:admin-totp-enroll",
    limit: 10,
    windowSeconds: ADMIN_TOTP_MAX_AGE_SECONDS,
    onStoreFailure: "fail-closed",
  },
  adminRecoveryConfirm: {
    keyPrefix: "okkhor:ratelimit:auth:admin-recovery-confirm",
    limit: 10,
    windowSeconds: ADMIN_TOTP_MAX_AGE_SECONDS,
    onStoreFailure: "fail-closed",
  },
  // The owner portal's own scopes (spec §4.4). The owner's TOTP is always required, so its first
  // factor and the two confirms each get a coarse per-client floor; the confirms share the admin
  // handle lifetime, mirroring the admin scopes above. A store outage must not lift the throttle.
  ownerLogin: {
    keyPrefix: "okkhor:ratelimit:auth:owner-login",
    limit: 10,
    windowSeconds: 300,
    onStoreFailure: "fail-closed",
  },
  ownerTotpConfirm: {
    keyPrefix: "okkhor:ratelimit:auth:owner-totp-confirm",
    limit: 10,
    windowSeconds: ADMIN_TOTP_MAX_AGE_SECONDS,
    onStoreFailure: "fail-closed",
  },
  ownerTotpEnroll: {
    keyPrefix: "okkhor:ratelimit:auth:owner-totp-enroll",
    limit: 10,
    windowSeconds: ADMIN_TOTP_MAX_AGE_SECONDS,
    onStoreFailure: "fail-closed",
  },
  ownerStaffMutation: {
    keyPrefix: "okkhor:ratelimit:auth:owner-staff-mutation",
    limit: 10,
    windowSeconds: 300,
    onStoreFailure: "fail-closed",
  },
  profilePinVerify: {
    keyPrefix: "okkhor:ratelimit:auth:profile-pin",
    limit: 5,
    windowSeconds: 900,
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

/** How many failed `login_stepup` confirms burn the step-up handle (2d §6.5). */
const LOGIN_STEPUP_MAX_FAILED_ATTEMPTS = 5;

/**
 * Counts a failed `login_stepup` confirm against one signed handle (2d §6.5). Once
 * `LOGIN_STEPUP_MAX_FAILED_ATTEMPTS` misses accumulate, the handle is burned and the caller must
 * start a fresh sign-in; the `loginStepUpConfirm` scope (10 / code lifetime) is the coarse per-client
 * floor above this. The handle is hashed before it reaches the keyspace, like every other identifier.
 */
export async function recordLoginStepUpFailure(stepUpToken: string): Promise<boolean> {
  const count = await getEphemeralStore().increment(
    buildKey("okkhor:auth:stepup-fail", stepUpToken),
    LOGIN_STEPUP_MAX_AGE_SECONDS,
  );

  return count >= LOGIN_STEPUP_MAX_FAILED_ATTEMPTS;
}

/**
 * Counts a failed admin TOTP/recovery confirm against one signed handle (WP-C, C11). Once
 * `ADMIN_TOTP_MAX_FAILED_ATTEMPTS` misses accumulate, the handle is burned and the admin must start a
 * fresh sign-in; the per-client scopes above are the coarse floor. Mirrors
 * `recordLoginStepUpFailure`, hashing the handle before it reaches the keyspace.
 */
export async function recordAdminTotpFailure(adminToken: string): Promise<boolean> {
  const count = await getEphemeralStore().increment(
    buildKey("okkhor:auth:admin-totp-fail", adminToken),
    ADMIN_TOTP_MAX_AGE_SECONDS,
  );

  return count >= ADMIN_TOTP_MAX_FAILED_ATTEMPTS;
}

/**
 * Refuses a burned admin/owner TOTP handle before its code is verified or a session family is born.
 *
 * The five confirm routes can only *clear the cookie* when a handle burns, so the signed handle stays
 * valid server-side: a client that retained `adminToken`/`ownerToken` could keep submitting, and from
 * another address it would not even meet the per-client throttle. Reading the recorded count and
 * refusing the handle closes that hole — the fifth miss is what burns it, and every later request for
 * the same handle is rejected regardless of origin. Fails closed on a store outage, like the confirm
 * scopes above: an unavailable store must not un-burn a handle.
 */
export async function assertTotpHandleNotBurned(adminToken: string) {
  let count: number;

  try {
    count = await getEphemeralStore().read(buildKey("okkhor:auth:admin-totp-fail", adminToken));
  } catch (error) {
    console.error("[auth] Rate-limit store unavailable while checking a TOTP handle.", error);

    throw new AuthError(AUTH_STORE_FAILURE_MESSAGE, "AUTH_RATE_LIMITED", 429);
  }

  if (count >= ADMIN_TOTP_MAX_FAILED_ATTEMPTS) {
    throw new AuthError(
      "The sign-in cannot be completed. Please sign in again.",
      "AUTH_VERIFICATION_INVALID",
      401,
    );
  }
}

/**
 * Counts a failed `password_reset` confirm against one *account* (the reset-collision fix). Once
 * `PASSWORD_RESET_MAX_FAILED_ATTEMPTS` misses accumulate, the account's active reset code is burned
 * and the caller must request a fresh one — so the 6-digit space cannot be ground against a single
 * account inside the code's validity. Keyed by the account id (hashed like every other identifier),
 * and windowed to the code lifetime, mirroring `recordLoginStepUpFailure`. Returns `true` when the
 * caller should invalidate the current code.
 */
export async function recordPasswordResetFailure(userId: string): Promise<boolean> {
  const count = await getEphemeralStore().increment(
    buildKey("okkhor:auth:password-reset-fail", userId),
    PASSWORD_RESET_MAX_AGE_SECONDS,
  );

  return count >= PASSWORD_RESET_MAX_FAILED_ATTEMPTS;
}

/**
 * Counts a failed passwordless `login_code` confirm against one account. Once
 * `LOGIN_CODE_MAX_FAILED_ATTEMPTS` misses accumulate, the active sign-in code is burned and the
 * member must request a fresh one.
 */
export async function recordLoginCodeFailure(userId: string): Promise<boolean> {
  const count = await getEphemeralStore().increment(
    buildKey("okkhor:auth:login-code-fail", userId),
    LOGIN_CODE_MAX_AGE_SECONDS,
  );

  return count >= LOGIN_CODE_MAX_FAILED_ATTEMPTS;
}

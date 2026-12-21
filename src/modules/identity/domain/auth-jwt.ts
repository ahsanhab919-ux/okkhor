import type { JWTPayload } from "jose";
import { SignJWT } from "jose/jwt/sign";
import { jwtVerify } from "jose/jwt/verify";
import { importPKCS8, importSPKI } from "jose/key/import";

import {
  ACCESS_TOKEN_MAX_AGE_SECONDS,
  ADMIN_TOTP_MAX_AGE_SECONDS,
  LOGIN_STEPUP_MAX_AGE_SECONDS,
  OWNER_ACCESS_TOKEN_MAX_AGE_SECONDS,
  REFRESH_TOKEN_MAX_AGE_SECONDS,
  getAuthIssuer,
  getAuthPublicKey,
  getAuthSecretKey,
  getAuthSigningAlgorithm,
  getAuthSigningPrivateKey,
} from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import type { AccessClaims, AccountKind, RefreshTokenClaims, UserProfile } from "@/src/modules/identity/domain/auth-types";

const ACCESS_TOKEN_CLAIM_TYPE = "access";

/**
 * Signs the access token. The audience is stamped from the account kind and decides both the claim
 * set and the TTL (spec §3.7, §4.4): a member token carries member roles, a staff token carries the
 * tier and the granted scopes, and the owner's token expires sooner.
 */
export async function signAccessToken(
  user: UserProfile,
  sessionId: string,
  audience: AccountKind,
  scopes: string[] = [],
) {
  const claims =
    audience === "staff"
      ? {
          aud: "staff" as const,
          staffTier: user.staffTier ?? "admin",
          scopes,
          emailVerified: user.emailVerifiedAt !== undefined,
          sessionId,
          type: ACCESS_TOKEN_CLAIM_TYPE,
        }
      : {
          aud: "member" as const,
          phoneNumber: user.phoneNumber,
          emailVerified: user.emailVerifiedAt !== undefined,
          roles: user.roles,
          sessionId,
          type: ACCESS_TOKEN_CLAIM_TYPE,
        };

  const maxAge =
    user.staffTier === "owner" ? OWNER_ACCESS_TOKEN_MAX_AGE_SECONDS : ACCESS_TOKEN_MAX_AGE_SECONDS;

  if (getAuthSigningAlgorithm() === "EdDSA") {
    const privateKey = await importPKCS8(getAuthSigningPrivateKey(), "EdDSA");

    return new SignJWT({ ...claims })
      .setProtectedHeader({ alg: "EdDSA" })
      .setSubject(user.id)
      .setIssuer(getAuthIssuer())
      .setIssuedAt()
      .setExpirationTime(`${maxAge}s`)
      .sign(privateKey);
  }

  return new SignJWT({ ...claims })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuer(getAuthIssuer())
    .setIssuedAt()
    .setExpirationTime(`${maxAge}s`)
    .sign(await getAuthSecretKey());
}

export async function signRefreshToken(
  userId: string,
  sessionId: string,
  deviceId?: string,
  maxAgeSeconds: number = REFRESH_TOKEN_MAX_AGE_SECONDS,
): Promise<string> {
  return new SignJWT({ sessionId, deviceId, type: "refresh" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuer(getAuthIssuer())
    .setIssuedAt()
    .setExpirationTime(`${maxAgeSeconds}s`)
    .sign(await getAuthSecretKey());
}

/**
 * Asserts the token's issuer (backend-audit F-4). A token carrying a *different* `iss` is rejected; an
 * **absent** `iss` is accepted so a token minted before this binding shipped keeps working until it
 * expires — the same compatibility contract the absent-`aud` read below follows (spec §3.7, §7). The
 * check is a plain string compare run after the signature is verified, so it adds no second verify.
 */
function assertIssuer(payload: JWTPayload): void {
  if (payload.iss !== undefined && payload.iss !== getAuthIssuer()) {
    throw new AuthError("Token was issued by an unknown authority.", "AUTH_TOKEN_INVALID", 401);
  }
}

/**
 * The one claim reader the origin and the edge share. An **absent** `aud` reads as `member` — that is
 * what keeps a token minted before the deploy working until it expires (spec §3.7, §7).
 */
function toAccessClaims(payload: JWTPayload): AccessClaims {
  if (payload.type !== ACCESS_TOKEN_CLAIM_TYPE || typeof payload.sub !== "string" || typeof payload.sessionId !== "string") {
    throw new AuthError("Access token is invalid.", "AUTH_TOKEN_INVALID", 401);
  }

  // The audience is a closed set (backend-audit F-4): this origin mints only `member` and `staff`. An
  // absent `aud` still reads as `member` for a pre-deploy token, but any *other* present audience is a
  // foreign token and is rejected — never silently downgraded to a member session.
  if (payload.aud !== undefined && payload.aud !== "member" && payload.aud !== "staff") {
    throw new AuthError("Access token carries an unknown audience.", "AUTH_TOKEN_INVALID", 401);
  }

  if (payload.aud === "staff") {
    return {
      sub: payload.sub,
      sessionId: payload.sessionId,
      emailVerified: payload.emailVerified === true,
      aud: "staff",
      staffTier: payload.staffTier === "owner" ? "owner" : "admin",
      scopes: Array.isArray(payload.scopes) ? (payload.scopes as string[]) : [],
      type: "access",
    };
  }

  return {
    sub: payload.sub,
    sessionId: payload.sessionId,
    phoneNumber: typeof payload.phoneNumber === "string" ? payload.phoneNumber : undefined,
    emailVerified: payload.emailVerified === true,
    aud: "member",
    roles: Array.isArray(payload.roles) ? (payload.roles as UserProfile["roles"]) : ["learner"],
    type: "access",
  };
}

/** Verifies an access token, accepting the EdDSA signature on both the origin and the edge. */
export async function verifyAccessToken(token: string): Promise<AccessClaims> {
  try {
    return toAccessClaims(await verifyAccessTokenPayload(token));
  } catch {
    throw new AuthError("Access token is invalid or expired.", "AUTH_TOKEN_INVALID", 401);
  }
}

export async function verifyRefreshToken(token: string): Promise<RefreshTokenClaims> {
  try {
    const { payload } = await jwtVerify(token, await getAuthSecretKey(), { algorithms: ["HS256"] });

    assertIssuer(payload);

    if (payload.type !== "refresh" || typeof payload.sub !== "string" || typeof payload.sessionId !== "string") {
      throw new AuthError("Refresh token is invalid.", "AUTH_TOKEN_INVALID", 401);
    }

    return {
      sub: payload.sub,
      sessionId: payload.sessionId,
      type: "refresh",
    };
  } catch {
    throw new AuthError("Refresh token is invalid or expired.", "AUTH_TOKEN_INVALID", 401);
  }
}

const STEPUP_TOKEN_TYPE = "stepup";

/** Mints the short-lived step-up handle (2d §6.2, D-2): a signed JWT carrying only the user id. */
export async function signStepUpToken(userId: string): Promise<string> {
  return new SignJWT({ type: STEPUP_TOKEN_TYPE })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuer(getAuthIssuer())
    .setIssuedAt()
    .setExpirationTime(`${LOGIN_STEPUP_MAX_AGE_SECONDS}s`)
    .sign(await getAuthSecretKey());
}

/** Verifies the step-up handle and returns its subject; throws on a bad signature, expiry, or type. */
export async function verifyStepUpToken(token: string): Promise<{ userId: string }> {
  const { payload } = await jwtVerify(token, await getAuthSecretKey(), { algorithms: ["HS256"] });

  assertIssuer(payload);

  if (payload.type !== STEPUP_TOKEN_TYPE || typeof payload.sub !== "string") {
    throw new Error("Invalid step-up token.");
  }

  return { userId: payload.sub };
}

const ADMIN_TOTP_TOKEN_TYPE = "admin_totp";

/**
 * Mints the short-lived admin TOTP handle (WP-C, C8): a signed JWT carrying only the user id. It is
 * deliberately distinct from the member step-up handle so an admin handle cannot be redeemed at the
 * member step-up endpoint and vice-versa (`2026-12-05-admin-signin-hardening-design.md` §3 C8).
 */
export async function signAdminTotpToken(userId: string): Promise<string> {
  return new SignJWT({ type: ADMIN_TOTP_TOKEN_TYPE })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuer(getAuthIssuer())
    .setIssuedAt()
    .setExpirationTime(`${ADMIN_TOTP_MAX_AGE_SECONDS}s`)
    .sign(await getAuthSecretKey());
}

/** Verifies the admin TOTP handle and returns its subject; throws on a bad signature, expiry, or type. */
export async function verifyAdminTotpToken(token: string): Promise<{ userId: string }> {
  try {
    const { payload } = await jwtVerify(token, await getAuthSecretKey(), { algorithms: ["HS256"] });

    assertIssuer(payload);

    if (payload.type !== ADMIN_TOTP_TOKEN_TYPE || typeof payload.sub !== "string") {
      throw new AuthError("The admin verification handle is invalid.", "AUTH_TOKEN_INVALID", 401);
    }

    return { userId: payload.sub };
  } catch {
    throw new AuthError("The admin verification handle is invalid or expired.", "AUTH_TOKEN_INVALID", 401);
  }
}

/**
 * The edge verifier. It accepts the current EdDSA access token and, during the 15-minute cutover overlap
 * (hybrid spec §12), an in-flight HS256 token — so rotating the algorithm never invalidates a live
 * session. It is jose-only and imports no Node builtin, so the Edge-runtime middleware can call it.
 */
export async function verifyAccessTokenEdge(token: string): Promise<AccessClaims> {
  try {
    return toAccessClaims(await verifyAccessTokenPayload(token));
  } catch {
    throw new AuthError("Access token is invalid or expired.", "AUTH_TOKEN_INVALID", 401);
  }
}

/**
 * Verifies the signature and returns the raw payload; throws on a bad token. It is jose-only and touches
 * no Node builtin, so the Edge-runtime middleware can call it. During the cutover overlap the configured
 * algorithm is EdDSA while an in-flight token may still be HS256, so the EdDSA attempt falls through to
 * the symmetric check rather than failing the request (hybrid spec §12). The issuer check runs once on
 * whichever branch verified the signature — it is deliberately *outside* the EdDSA try/catch so a
 * wrong-issuer EdDSA token is rejected outright rather than falling through to the HS256 attempt.
 */
async function verifyAccessTokenPayload(token: string) {
  let payload: JWTPayload | undefined;

  if (getAuthSigningAlgorithm() === "EdDSA") {
    try {
      const publicKey = await importSPKI(getAuthPublicKey(), "EdDSA");
      ({ payload } = await jwtVerify(token, publicKey, { algorithms: ["EdDSA"] }));
    } catch {
      // Fall through to the HS256 dual-accept below (a live pre-cutover token).
    }
  }

  if (!payload) {
    ({ payload } = await jwtVerify(token, await getAuthSecretKey(), { algorithms: ["HS256"] }));
  }

  assertIssuer(payload);

  return payload;
}

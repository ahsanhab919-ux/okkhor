import { SignJWT, importPKCS8, importSPKI, jwtVerify } from "jose";

import {
  ACCESS_TOKEN_MAX_AGE_SECONDS,
  ADMIN_TOTP_MAX_AGE_SECONDS,
  LOGIN_STEPUP_MAX_AGE_SECONDS,
  REFRESH_TOKEN_MAX_AGE_SECONDS,
  getAuthPublicKey,
  getAuthSecretKey,
  getAuthSigningAlgorithm,
  getAuthSigningPrivateKey,
} from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import type { MemberAccessClaims, RefreshTokenClaims, UserProfile } from "@/src/modules/identity/domain/auth-types";

const ACCESS_TOKEN_CLAIM_TYPE = "access";

/**
 * Signs the access token. With `AUTH_JWT_ALG=EdDSA` it uses the asymmetric path the edge can verify from
 * the published public key; otherwise it keeps the historical HS256 signature. The payload shape and the
 * TTL are identical on both paths.
 */
export async function signAccessToken(user: UserProfile, sessionId: string) {
  const claims = {
    aud: "member" as const,
    phoneNumber: user.phoneNumber,
    emailVerified: user.emailVerifiedAt !== undefined,
    roles: user.roles,
    sessionId,
    type: ACCESS_TOKEN_CLAIM_TYPE,
  } satisfies Omit<MemberAccessClaims, "sub">;

  if (getAuthSigningAlgorithm() === "EdDSA") {
    const privateKey = await importPKCS8(getAuthSigningPrivateKey(), "EdDSA");

    return new SignJWT({ ...claims })
      .setProtectedHeader({ alg: "EdDSA" })
      .setSubject(user.id)
      .setIssuedAt()
      .setExpirationTime(`${ACCESS_TOKEN_MAX_AGE_SECONDS}s`)
      .sign(privateKey);
  }

  return new SignJWT({ ...claims })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TOKEN_MAX_AGE_SECONDS}s`)
    .sign(await getAuthSecretKey());
}

export async function signRefreshToken(
  userId: string,
  sessionId: string,
  deviceId?: string,
): Promise<string> {
  return new SignJWT({ sessionId, deviceId, type: "refresh" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${REFRESH_TOKEN_MAX_AGE_SECONDS}s`)
    .sign(await getAuthSecretKey());
}

/** Verifies an access token, accepting the EdDSA signature on both the origin and the edge. */
export async function verifyAccessToken(token: string): Promise<MemberAccessClaims> {
  try {
    const payload = await verifyAccessTokenPayload(token);

    if (payload.type !== ACCESS_TOKEN_CLAIM_TYPE || typeof payload.sub !== "string" || typeof payload.sessionId !== "string") {
      throw new AuthError("Access token is invalid.", "AUTH_TOKEN_INVALID", 401);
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
  } catch {
    throw new AuthError("Access token is invalid or expired.", "AUTH_TOKEN_INVALID", 401);
  }
}

export async function verifyRefreshToken(token: string): Promise<RefreshTokenClaims> {
  try {
    const { payload } = await jwtVerify(token, await getAuthSecretKey(), { algorithms: ["HS256"] });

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
    .setIssuedAt()
    .setExpirationTime(`${LOGIN_STEPUP_MAX_AGE_SECONDS}s`)
    .sign(await getAuthSecretKey());
}

/** Verifies the step-up handle and returns its subject; throws on a bad signature, expiry, or type. */
export async function verifyStepUpToken(token: string): Promise<{ userId: string }> {
  const { payload } = await jwtVerify(token, await getAuthSecretKey(), { algorithms: ["HS256"] });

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
    .setIssuedAt()
    .setExpirationTime(`${ADMIN_TOTP_MAX_AGE_SECONDS}s`)
    .sign(await getAuthSecretKey());
}

/** Verifies the admin TOTP handle and returns its subject; throws on a bad signature, expiry, or type. */
export async function verifyAdminTotpToken(token: string): Promise<{ userId: string }> {
  try {
    const { payload } = await jwtVerify(token, await getAuthSecretKey(), { algorithms: ["HS256"] });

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
export async function verifyAccessTokenEdge(token: string): Promise<MemberAccessClaims> {
  try {
    const payload = await verifyAccessTokenPayload(token);

    if (payload.type !== ACCESS_TOKEN_CLAIM_TYPE || typeof payload.sub !== "string" || typeof payload.sessionId !== "string") {
      throw new AuthError("Access token is invalid.", "AUTH_TOKEN_INVALID", 401);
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
  } catch {
    throw new AuthError("Access token is invalid or expired.", "AUTH_TOKEN_INVALID", 401);
  }
}

/**
 * Verifies the signature and returns the raw payload; throws on a bad token. It is jose-only and touches
 * no Node builtin, so the Edge-runtime middleware can call it. During the cutover overlap the configured
 * algorithm is EdDSA while an in-flight token may still be HS256, so the EdDSA attempt falls through to
 * the symmetric check rather than failing the request (hybrid spec §12).
 */
async function verifyAccessTokenPayload(token: string) {
  if (getAuthSigningAlgorithm() === "EdDSA") {
    try {
      const publicKey = await importSPKI(getAuthPublicKey(), "EdDSA");
      const { payload } = await jwtVerify(token, publicKey, { algorithms: ["EdDSA"] });

      return payload;
    } catch {
      // Fall through to the HS256 dual-accept below (a live pre-cutover token).
    }
  }

  const { payload } = await jwtVerify(token, await getAuthSecretKey(), { algorithms: ["HS256"] });

  return payload;
}

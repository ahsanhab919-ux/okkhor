import { jwtVerify } from "jose";
import jwt from "jsonwebtoken";

import {
  ACCESS_TOKEN_MAX_AGE_SECONDS,
  ADMIN_TOTP_MAX_AGE_SECONDS,
  LOGIN_STEPUP_MAX_AGE_SECONDS,
  REFRESH_TOKEN_MAX_AGE_SECONDS,
  getAuthSecret,
  getAuthSecretKey,
} from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import type { AccessTokenClaims, RefreshTokenClaims, UserProfile } from "@/src/modules/identity/domain/auth-types";

export async function signAccessToken(user: UserProfile, sessionId: string) {
  return jwt.sign(
    {
      phoneNumber: user.phoneNumber,
      emailVerified: user.emailVerifiedAt !== undefined,
      roles: user.roles,
      sessionId,
      type: "access",
    } satisfies Omit<AccessTokenClaims, "sub">,
    getAuthSecret(),
    {
      algorithm: "HS256",
      subject: user.id,
      expiresIn: ACCESS_TOKEN_MAX_AGE_SECONDS,
    },
  );
}

export async function signRefreshToken(
  userId: string,
  sessionId: string,
  deviceId?: string,
): Promise<string> {
  return new Promise((resolve, reject) => {
    jwt.sign(
      { sessionId, deviceId, type: "refresh" },
      getAuthSecret(),
      { algorithm: "HS256", subject: userId, expiresIn: REFRESH_TOKEN_MAX_AGE_SECONDS },
      (error, token) => {
        if (error || !token) {
          reject(error ?? new Error("Could not sign the refresh token."));
          return;
        }

        resolve(token);
      },
    );
  });
}

export async function verifyAccessToken(token: string): Promise<AccessTokenClaims> {
  try {
    const payload = jwt.verify(token, getAuthSecret(), { algorithms: ["HS256"] }) as jwt.JwtPayload;

    if (payload.type !== "access" || typeof payload.sub !== "string" || typeof payload.sessionId !== "string") {
      throw new AuthError("Access token is invalid.", "AUTH_TOKEN_INVALID", 401);
    }

    return {
      sub: payload.sub,
      sessionId: payload.sessionId,
      phoneNumber: typeof payload.phoneNumber === "string" ? payload.phoneNumber : undefined,
      emailVerified: payload.emailVerified === true,
      roles: Array.isArray(payload.roles) ? (payload.roles as UserProfile["roles"]) : ["learner"],
      type: "access",
    };
  } catch {
    throw new AuthError("Access token is invalid or expired.", "AUTH_TOKEN_INVALID", 401);
  }
}

export async function verifyRefreshToken(token: string): Promise<RefreshTokenClaims> {
  try {
    const payload = jwt.verify(token, getAuthSecret(), { algorithms: ["HS256"] }) as jwt.JwtPayload;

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
  return new Promise((resolve, reject) => {
    jwt.sign(
      { type: STEPUP_TOKEN_TYPE },
      getAuthSecret(),
      { algorithm: "HS256", subject: userId, expiresIn: LOGIN_STEPUP_MAX_AGE_SECONDS },
      (error, token) => {
        if (error || !token) {
          reject(error ?? new Error("Could not sign the step-up token."));
          return;
        }

        resolve(token);
      },
    );
  });
}

/** Verifies the step-up handle and returns its subject; throws on a bad signature, expiry, or type. */
export async function verifyStepUpToken(token: string): Promise<{ userId: string }> {
  const { payload } = await jwtVerify(token, getAuthSecretKey(), { algorithms: ["HS256"] });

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
  return new Promise((resolve, reject) => {
    jwt.sign(
      { type: ADMIN_TOTP_TOKEN_TYPE },
      getAuthSecret(),
      { algorithm: "HS256", subject: userId, expiresIn: ADMIN_TOTP_MAX_AGE_SECONDS },
      (error, token) => {
        if (error || !token) {
          reject(error ?? new Error("Could not sign the admin TOTP token."));
          return;
        }

        resolve(token);
      },
    );
  });
}

/** Verifies the admin TOTP handle and returns its subject; throws on a bad signature, expiry, or type. */
export async function verifyAdminTotpToken(token: string): Promise<{ userId: string }> {
  try {
    const { payload } = await jwtVerify(token, getAuthSecretKey(), { algorithms: ["HS256"] });

    if (payload.type !== ADMIN_TOTP_TOKEN_TYPE || typeof payload.sub !== "string") {
      throw new AuthError("The admin verification handle is invalid.", "AUTH_TOKEN_INVALID", 401);
    }

    return { userId: payload.sub };
  } catch {
    throw new AuthError("The admin verification handle is invalid or expired.", "AUTH_TOKEN_INVALID", 401);
  }
}

export async function verifyAccessTokenEdge(token: string): Promise<AccessTokenClaims> {
  try {
    const { payload } = await jwtVerify(token, getAuthSecretKey(), { algorithms: ["HS256"] });

    if (payload.type !== "access" || typeof payload.sub !== "string" || typeof payload.sessionId !== "string") {
      throw new AuthError("Access token is invalid.", "AUTH_TOKEN_INVALID", 401);
    }

    return {
      sub: payload.sub,
      sessionId: payload.sessionId,
      phoneNumber: typeof payload.phoneNumber === "string" ? payload.phoneNumber : undefined,
      emailVerified: payload.emailVerified === true,
      roles: Array.isArray(payload.roles) ? (payload.roles as UserProfile["roles"]) : ["learner"],
      type: "access",
    };
  } catch {
    throw new AuthError("Access token is invalid or expired.", "AUTH_TOKEN_INVALID", 401);
  }
}

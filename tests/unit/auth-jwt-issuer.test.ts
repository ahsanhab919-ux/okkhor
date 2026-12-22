import { SignJWT, decodeJwt } from "jose";
import { afterEach, describe, expect, it, vi } from "vitest";

import { getAuthSecretKey } from "@/src/modules/identity/domain/auth-config";
import {
  signAccessToken,
  signAdminTotpToken,
  signRefreshToken,
  signStepUpToken,
  verifyAccessToken,
  verifyAccessTokenEdge,
  verifyAdminTotpToken,
  verifyRefreshToken,
  verifyStepUpToken,
} from "@/src/modules/identity/domain/auth-jwt";
import type { UserProfile } from "@/src/modules/identity/domain/auth-types";

function member(overrides: Partial<UserProfile> = {}): UserProfile {
  const now = new Date().toISOString();
  return {
    id: "u-1",
    email: "member@example.com",
    displayName: "Member",
    locale: "en",
    roles: ["learner"],
    accountKind: "member",
    createdAt: now,
    updatedAt: now,
    passwordUpdatedAt: now,
    ...overrides,
  };
}

/**
 * Mints a token with the *real* test signing secret but an explicit (or omitted) issuer, so a test can
 * present a token this platform would never have minted — the only way to exercise the `iss` binding.
 */
async function mintWithIssuer(payload: Record<string, unknown>, issuer?: string) {
  const jwt = new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setSubject("u-1")
    .setIssuedAt()
    .setExpirationTime("300s");

  if (issuer !== undefined) {
    jwt.setIssuer(issuer);
  }

  return jwt.sign(await getAuthSecretKey());
}

const FOREIGN_ISSUER = "someone-else";

function accessClaims(overrides: Record<string, unknown> = {}) {
  return { aud: "member", sessionId: "s-1", type: "access", roles: ["learner"], emailVerified: true, ...overrides };
}

afterEach(() => vi.unstubAllEnvs());

describe("the token issuer binding", () => {
  it("mints every token type with the configured issuer", async () => {
    const tokens = [
      await signAccessToken(member(), "s-1", "member"),
      await signRefreshToken("u-1", "s-1"),
      await signStepUpToken("u-1"),
      await signAdminTotpToken("u-1"),
    ];

    for (const token of tokens) {
      expect(decodeJwt(token).iss).toBe("okkhor");
    }
  });

  it("honours AUTH_JWT_ISSUER when set", async () => {
    vi.stubEnv("AUTH_JWT_ISSUER", "okkhor-qa");

    const token = await signAccessToken(member(), "s-1", "member");

    expect(decodeJwt(token).iss).toBe("okkhor-qa");
    await expect(verifyAccessToken(token)).resolves.toMatchObject({ sub: "u-1" });
  });

  it("rejects a differently-issued token on every verify path", async () => {
    const foreign = {
      access: await mintWithIssuer(accessClaims(), FOREIGN_ISSUER),
      refresh: await mintWithIssuer({ sessionId: "s-1", type: "refresh" }, FOREIGN_ISSUER),
      stepUp: await mintWithIssuer({ type: "stepup" }, FOREIGN_ISSUER),
      admin: await mintWithIssuer({ type: "admin_totp" }, FOREIGN_ISSUER),
    };

    await expect(verifyAccessToken(foreign.access)).rejects.toMatchObject({ code: "AUTH_TOKEN_INVALID" });
    await expect(verifyAccessTokenEdge(foreign.access)).rejects.toMatchObject({ code: "AUTH_TOKEN_INVALID" });
    await expect(verifyRefreshToken(foreign.refresh)).rejects.toMatchObject({ code: "AUTH_TOKEN_INVALID" });
    await expect(verifyStepUpToken(foreign.stepUp)).rejects.toMatchObject({ code: "AUTH_TOKEN_INVALID" });
    await expect(verifyAdminTotpToken(foreign.admin)).rejects.toMatchObject({ code: "AUTH_TOKEN_INVALID" });
  });

  it("rejects a token issued by a different authority even when AUTH_JWT_ISSUER is customized", async () => {
    vi.stubEnv("AUTH_JWT_ISSUER", "okkhor-qa");

    const token = await mintWithIssuer(accessClaims(), "okkhor");

    await expect(verifyAccessToken(token)).rejects.toMatchObject({ code: "AUTH_TOKEN_INVALID" });
  });

  it("rejects a token with a missing issuer on every verify path", async () => {
    const missingIssAccess = await mintWithIssuer(accessClaims());
    const missingIssRefresh = await mintWithIssuer({ sessionId: "s-1", type: "refresh" });
    const missingIssStepUp = await mintWithIssuer({ type: "stepup" });
    const missingIssAdmin = await mintWithIssuer({ type: "admin_totp" });

    expect(decodeJwt(missingIssAccess).iss).toBeUndefined();
    await expect(verifyAccessToken(missingIssAccess)).rejects.toMatchObject({ code: "AUTH_TOKEN_INVALID" });
    await expect(verifyAccessTokenEdge(missingIssAccess)).rejects.toMatchObject({ code: "AUTH_TOKEN_INVALID" });
    await expect(verifyRefreshToken(missingIssRefresh)).rejects.toMatchObject({ code: "AUTH_TOKEN_INVALID" });
    await expect(verifyStepUpToken(missingIssStepUp)).rejects.toMatchObject({ code: "AUTH_TOKEN_INVALID" });
    await expect(verifyAdminTotpToken(missingIssAdmin)).rejects.toMatchObject({ code: "AUTH_TOKEN_INVALID" });
  });
});

describe("the access-token audience is a closed set", () => {
  it("rejects an access token minted for a foreign audience", async () => {
    const token = await mintWithIssuer(accessClaims({ aud: "partner" }), "okkhor");

    await expect(verifyAccessToken(token)).rejects.toMatchObject({ code: "AUTH_TOKEN_INVALID" });
    await expect(verifyAccessTokenEdge(token)).rejects.toMatchObject({ code: "AUTH_TOKEN_INVALID" });
  });

  it("rejects an access token with a missing audience", async () => {
    const token = await mintWithIssuer(accessClaims({ aud: undefined }), "okkhor");

    await expect(verifyAccessToken(token)).rejects.toMatchObject({ code: "AUTH_TOKEN_INVALID" });
    await expect(verifyAccessTokenEdge(token)).rejects.toMatchObject({ code: "AUTH_TOKEN_INVALID" });
  });

  it("keeps the staff audience selected by a staff token", async () => {
    const token = await signAccessToken(
      member({ accountKind: "staff", staffTier: "admin", roles: [] }),
      "s-1",
      "staff",
    );

    await expect(verifyAccessToken(token)).resolves.toMatchObject({
      aud: "staff",
      staffTier: "admin",
    });
  });
});

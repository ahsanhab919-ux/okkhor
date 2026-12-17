// @vitest-environment node
import { SignJWT, decodeJwt, exportPKCS8, exportSPKI, generateKeyPair, importPKCS8 } from "jose";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  signAccessToken,
  verifyAccessToken,
  verifyAccessTokenEdge,
} from "@/src/modules/identity/domain/auth-jwt";
import type { UserProfile } from "@/src/modules/identity/domain/auth-types";

function makeUser(): UserProfile {
  return {
    id: "user-1",
    email: "user-1@example.com",
    displayName: "User One",
    locale: "en",
    roles: ["learner"],
    accountKind: "member" as const,
    createdAt: "2026-12-06T00:00:00.000Z",
    updatedAt: "2026-12-06T00:00:00.000Z",
    passwordUpdatedAt: "2026-12-06T00:00:00.000Z",
  };
}

async function stubEdDsaKeys() {
  const { privateKey, publicKey } = await generateKeyPair("EdDSA", { crv: "Ed25519", extractable: true });
  vi.stubEnv("AUTH_JWT_ALG", "EdDSA");
  vi.stubEnv("AUTH_JWT_PRIVATE_KEY", await exportPKCS8(privateKey));
  vi.stubEnv("AUTH_JWT_PUBLIC_KEY", await exportSPKI(publicKey));
}

afterEach(() => vi.unstubAllEnvs());

describe("EdDSA access tokens", () => {
  it("signs the access token with the EdDSA algorithm when configured", async () => {
    await stubEdDsaKeys();

    const token = await signAccessToken(makeUser(), "session-1", "member");
    const [encodedHeader] = token.split(".");
    const header = JSON.parse(Buffer.from(encodedHeader, "base64url").toString());

    expect(header.alg).toBe("EdDSA");
  });

  it("round-trips through the origin verifier", async () => {
    await stubEdDsaKeys();

    const token = await signAccessToken(makeUser(), "session-1", "member");

    await expect(verifyAccessToken(token)).resolves.toMatchObject({
      sub: "user-1",
      sessionId: "session-1",
      type: "access",
    });
  });

  it("round-trips through the edge verifier", async () => {
    await stubEdDsaKeys();

    const token = await signAccessToken(makeUser(), "session-1", "member");

    await expect(verifyAccessTokenEdge(token)).resolves.toMatchObject({
      sub: "user-1",
      sessionId: "session-1",
      type: "access",
    });
  });

  it("carries the issuer claim on an EdDSA access token", async () => {
    await stubEdDsaKeys();

    const token = await signAccessToken(makeUser(), "session-1", "member");

    expect(decodeJwt(token).iss).toBe("okkhor");
  });

  it("rejects an EdDSA access token issued by a foreign authority", async () => {
    await stubEdDsaKeys();
    const privateKey = await importPKCS8(process.env.AUTH_JWT_PRIVATE_KEY!, "EdDSA");

    // A signature-valid EdDSA token this platform never minted (wrong `iss`). The issuer check runs
    // after the EdDSA verify but outside its fall-through, so the token is refused outright.
    const foreign = await new SignJWT({ aud: "member", sessionId: "session-1", type: "access", roles: ["learner"] })
      .setProtectedHeader({ alg: "EdDSA" })
      .setSubject("user-1")
      .setIssuer("someone-else")
      .setIssuedAt()
      .setExpirationTime("300s")
      .sign(privateKey);

    await expect(verifyAccessToken(foreign)).rejects.toMatchObject({ code: "AUTH_TOKEN_INVALID" });
    await expect(verifyAccessTokenEdge(foreign)).rejects.toMatchObject({ code: "AUTH_TOKEN_INVALID" });
  });

  it("still signs and verifies HS256 when EdDSA is not configured", async () => {
    vi.stubEnv("AUTH_JWT_ALG", "");
    const token = await signAccessToken(makeUser(), "session-1", "member");
    const [encodedHeader] = token.split(".");
    const header = JSON.parse(Buffer.from(encodedHeader, "base64url").toString());

    expect(header.alg).toBe("HS256");
    await expect(verifyAccessToken(token)).resolves.toMatchObject({ sub: "user-1" });
    await expect(verifyAccessTokenEdge(token)).resolves.toMatchObject({ sub: "user-1" });
  });

  it("rejects a token whose signature is tampered with", async () => {
    await stubEdDsaKeys();

    const token = await signAccessToken(makeUser(), "session-1", "member");
    const [header, payload] = token.split(".");
    const forged = `${header}.${payload}.AAAAtampered`;

    await expect(verifyAccessToken(forged)).rejects.toMatchObject({ code: "AUTH_TOKEN_INVALID" });
    await expect(verifyAccessTokenEdge(forged)).rejects.toMatchObject({ code: "AUTH_TOKEN_INVALID" });
  });
});

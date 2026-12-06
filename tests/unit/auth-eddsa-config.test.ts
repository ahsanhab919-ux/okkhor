// @vitest-environment node
import { exportPKCS8, exportSPKI, generateKeyPair } from "jose";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  getAuthJwksUrl,
  getAuthPublicKey,
  getAuthSigningAlgorithm,
  getAuthSigningPrivateKey,
} from "@/src/modules/identity/domain/auth-config";

afterEach(() => vi.unstubAllEnvs());

describe("EdDSA signing configuration", () => {
  it("defaults to HS256 when nothing is configured", () => {
    vi.stubEnv("AUTH_JWT_ALG", "");

    expect(getAuthSigningAlgorithm()).toBe("HS256");
  });

  it("selects EdDSA only for the explicit EdDSA value", () => {
    vi.stubEnv("AUTH_JWT_ALG", "EdDSA");
    expect(getAuthSigningAlgorithm()).toBe("EdDSA");

    vi.stubEnv("AUTH_JWT_ALG", "eddsa");
    expect(getAuthSigningAlgorithm()).toBe("EdDSA");

    vi.stubEnv("AUTH_JWT_ALG", "RS256");
    expect(getAuthSigningAlgorithm()).toBe("HS256");
  });

  it("returns the configured private and public keys", async () => {
    const { privateKey, publicKey } = await generateKeyPair("EdDSA", { crv: "Ed25519", extractable: true });
    const privatePem = await exportPKCS8(privateKey);
    const publicPem = await exportSPKI(publicKey);

    vi.stubEnv("AUTH_JWT_PRIVATE_KEY", privatePem);
    vi.stubEnv("AUTH_JWT_PUBLIC_KEY", publicPem);

    expect(getAuthSigningPrivateKey()).toBe(privatePem);
    expect(getAuthPublicKey()).toBe(publicPem);
  });

  it("throws when the private key is required but absent", () => {
    vi.stubEnv("AUTH_JWT_PRIVATE_KEY", "");

    expect(() => getAuthSigningPrivateKey()).toThrow(/AUTH_JWT_PRIVATE_KEY is required/);
  });

  it("throws when the public key is required but absent", () => {
    vi.stubEnv("AUTH_JWT_PUBLIC_KEY", "");

    expect(() => getAuthPublicKey()).toThrow(/AUTH_JWT_PUBLIC_KEY is required/);
  });

  it("returns undefined when no JWKS url is configured", () => {
    vi.stubEnv("AUTH_JWT_JWKS_URL", "");

    expect(getAuthJwksUrl()).toBeUndefined();
  });
});

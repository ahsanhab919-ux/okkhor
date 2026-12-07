// @vitest-environment node
import { SignJWT, createLocalJWKSet, exportPKCS8, exportSPKI, generateKeyPair, jwtVerify } from "jose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { buildJwks } from "@/src/modules/identity/domain/auth-jwks";

let privateKeyPem = "";
let publicKeyPem = "";

beforeEach(async () => {
  const { privateKey, publicKey } = await generateKeyPair("EdDSA", { crv: "Ed25519", extractable: true });
  privateKeyPem = await exportPKCS8(privateKey);
  publicKeyPem = await exportSPKI(publicKey);
  vi.stubEnv("AUTH_JWT_PUBLIC_KEY", publicKeyPem);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("buildJwks", () => {
  it("publishes exactly one EdDSA signing key", async () => {
    const jwks = await buildJwks();

    expect(jwks.keys).toHaveLength(1);
    expect(jwks.keys[0]).toMatchObject({ kty: "OKP", crv: "Ed25519", use: "sig", alg: "EdDSA" });
    expect(typeof jwks.keys[0].kid).toBe("string");
  });

  it("never exposes the private key material", async () => {
    const jwks = await buildJwks();

    expect(jwks.keys[0]).not.toHaveProperty("d");
  });

  it("verifies a token signed by the matching private key", async () => {
    const { importPKCS8 } = await import("jose");
    const jwks = await buildJwks();
    const token = await new SignJWT({ scope: "test" })
      .setProtectedHeader({ alg: "EdDSA" })
      .setSubject("user-1")
      .setExpirationTime("5m")
      .sign(await importPKCS8(privateKeyPem, "EdDSA"));

    const { payload } = await jwtVerify(token, createLocalJWKSet(jwks), { algorithms: ["EdDSA"] });

    expect(payload.sub).toBe("user-1");
  });
});

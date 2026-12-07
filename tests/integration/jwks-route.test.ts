// @vitest-environment node
import { exportPKCS8, exportSPKI, generateKeyPair } from "jose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let publicKeyPem = "";
let privateKeyPem = "";

beforeEach(async () => {
  const { privateKey, publicKey } = await generateKeyPair("EdDSA", { crv: "Ed25519", extractable: true });
  privateKeyPem = await exportPKCS8(privateKey);
  publicKeyPem = await exportSPKI(publicKey);
  vi.stubEnv("AUTH_JWT_ALG", "EdDSA");
  vi.stubEnv("AUTH_JWT_PRIVATE_KEY", privateKeyPem);
  vi.stubEnv("AUTH_JWT_PUBLIC_KEY", publicKeyPem);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("GET /well-known/jwks.json", () => {
  it("returns 200 with the public JWKS and a cacheable response", async () => {
    const { GET } = await import("@/app/well-known/jwks.json/route");

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.headers.get("cache-control")).toContain("max-age");
    expect(body.keys).toHaveLength(1);
    expect(body.keys[0]).toMatchObject({ kty: "OKP", crv: "Ed25519", use: "sig", alg: "EdDSA" });
    expect(body.keys[0]).not.toHaveProperty("d");
  });
});

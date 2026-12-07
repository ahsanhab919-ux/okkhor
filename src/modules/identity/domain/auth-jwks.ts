// src/modules/identity/domain/auth-jwks.ts
import { calculateJwkThumbprint, exportJWK, importSPKI, type JSONWebKeySet } from "jose";

import { getAuthPublicKey } from "@/src/modules/identity/domain/auth-config";

/**
 * Builds the public JSON Web Key Set the edge verifies access tokens against (hybrid spec §6.4). The set
 * carries only the public half of the Ed25519 signing key; the private key never leaves the origin. The
 * `kid` is the RFC 7638 JWK thumbprint, so a key rotation produces a new, self-describing `kid` that the
 * Worker resolves without a redeploy.
 */
export async function buildJwks(): Promise<JSONWebKeySet> {
  const publicKey = await importSPKI(getAuthPublicKey(), "EdDSA");
  const jwk = await exportJWK(publicKey);
  const kid = await calculateJwkThumbprint(jwk);

  return { keys: [{ ...jwk, use: "sig", alg: "EdDSA", kid }] };
}

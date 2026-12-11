// app/well-known/jwks.json/route.ts
import { NextResponse } from "next/server";

import { getAuthSigningAlgorithm } from "@/src/modules/identity/domain/auth-config";
import { buildJwks } from "@/src/modules/identity/domain/auth-jwks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Publishes the public JSON Web Key Set the edge verifies access tokens against (hybrid spec §6.4). The
 * edge rewrite exposes this at the canonical `/.well-known/jwks.json`; the route lives at
 * `/well-known/jwks.json` because Next.js does not route dot-prefixed folders. The response is cacheable
 * so edge and intermediary caches absorb the JWKS fetch without touching the origin on every request.
 *
 * Only the asymmetric EdDSA path has a public key to disclose. Under the default HS256 the signing key
 * is symmetric and must never leave the origin, so the honest answer is an empty key set (RFC 7517
 * permits `keys: []`) rather than a 500 from the absent EdDSA public key.
 */
export async function GET() {
  const keys = getAuthSigningAlgorithm() === "EdDSA" ? (await buildJwks()).keys : [];

  return NextResponse.json(
    { keys },
    {
      headers: {
        "cache-control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
      },
    },
  );
}

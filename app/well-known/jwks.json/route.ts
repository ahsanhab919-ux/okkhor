// app/well-known/jwks.json/route.ts
import { NextResponse } from "next/server";

import { buildJwks } from "@/src/modules/identity/domain/auth-jwks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Publishes the public JSON Web Key Set the edge verifies access tokens against (hybrid spec §6.4). The
 * edge rewrite exposes this at the canonical `/.well-known/jwks.json`; the route lives at
 * `/well-known/jwks.json` because Next.js does not route dot-prefixed folders. The response is cacheable
 * so edge and intermediary caches absorb the JWKS fetch without touching the origin on every request.
 */
export async function GET() {
  const jwks = await buildJwks();

  return NextResponse.json(jwks, {
    headers: {
      "cache-control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}

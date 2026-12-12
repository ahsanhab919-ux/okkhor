import type { CacheLane } from "@platform/cache-status";
import { CONTEXT7_ASK_LINK_HEADER } from "@platform/context7-ask";
import { deliveryObjectKey } from "@platform/edge-delivery";
import { edgeCacheControl } from "@platform/edge-ttl";
import { surrogateKeysForPath } from "@platform/surrogate-keys-for-path";

/**
 * The R2 delivery read (`cacheable-public-surface.md` §6.1). The bytes are Next's own ISR output,
 * relocated, so the Worker streams them rather than rendering. `Cache-Control` is the §6 per-lane
 * TTL; `Vary` is limited to encoding (§4.1); the surrogate keys are stamped for §9 observability and
 * for Phase 5's reverse index.
 */
export function artifactKey(pagePathname: string): string {
  return deliveryObjectKey(pagePathname);
}

export function artifactResponse(
  object: R2ObjectBody,
  lane: CacheLane,
  pagePathname: string,
): Response {
  const headers = new Headers();
  headers.set("Content-Type", "text/html; charset=utf-8");
  const cacheControl = edgeCacheControl(lane);
  if (cacheControl) headers.set("Cache-Control", cacheControl);
  headers.set("Vary", "Accept-Encoding");
  headers.set("ETag", object.httpEtag);
  headers.set("Surrogate-Key", surrogateKeysForPath(pagePathname).join(" "));
  headers.set("X-Content-Type-Options", "nosniff");
  // Context7 Ask (`context7-ask.ts`): this reply is rebuilt with fresh headers, so the origin's
  // `Link` header would be lost on every cacheable lane. Emit the same value the origin sets.
  headers.set("Link", CONTEXT7_ASK_LINK_HEADER);

  // The body is always the artifact's bytes, even for a HEAD request: this is the response the edge
  // caches under the GET key, and a body-less entry would then be served to every later GET. The
  // caller strips the body for a HEAD reply, *after* the cache write (§6.1).
  return new Response(object.body, { status: 200, headers });
}

/**
 * The raw delivery artifact's key (`cacheable-public-surface.md` §6.1). Next hands the handler a
 * storage key of the shape `/route-cache/<kind>/<sha256>/<$><normalizedPagePath>`; the page path is
 * the segment after the delimiter, and the Worker recomputes the same key from the request. Keeping
 * the derivation here — one string rule, two callers — is what makes the artifact addressable from
 * the edge.
 */
export const DELIVERY_PREFIX = "cache/delivery";

/** The page pathname inside a handler storage key, or `undefined` when it is not a route-cache key. */
export function pagePathnameFromCacheKey(cacheKey: string): string | undefined {
  if (!cacheKey.startsWith("/route-cache/")) return undefined;
  const delimiter = cacheKey.indexOf("$");
  if (delimiter === -1) return undefined;

  return cacheKey.slice(delimiter + 1);
}

/** The R2 key the artifact for a page path lives at. The root page maps to one object, not a prefix. */
export function deliveryObjectKey(pagePathname: string): string {
  const path = pagePathname === "" || pagePathname === "/" ? "/index" : pagePathname;

  return `${DELIVERY_PREFIX}${path}`;
}

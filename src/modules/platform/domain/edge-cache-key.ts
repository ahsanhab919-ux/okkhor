import { isLocale, type Locale } from "./locale";
import { parseLocaleFromPath } from "./locale-path";

/**
 * The cache key (`cacheable-public-surface.md` §4.1): `host + locale-prefixed path + allowlisted
 * facet params`, plus content encoding, and **never a cookie**. It is one module so the edge Worker
 * that keys the cache and the origin that stamps the response cannot disagree about what a resource
 * is — the failure mode §6.1 calls "divergence risk".
 *
 * Tracking noise is stripped *before* keying (§4.1), so a shared link carrying a `utm_*` tail is a
 * hit rather than a miss. Facets are per-route allowlists, sorted before keying; everything else is
 * dropped. Case, trailing slash, and parameter order are canonicalized so one resource has one key —
 * a non-canonical `/BN/archive` is a misspelling the edge canonicalizes with a redirect, not a second
 * resource (this is `locale-path.ts`'s strictness, applied to the whole key).
 */
export const TRACKING_PARAMS: readonly string[] = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "fbclid",
  "gclid",
  "ref",
  "_gl",
];

/**
 * The facets each route keys on (§4.1). A route absent from this table keys on its path alone, so a
 * new route is cached without its query string until it is deliberately added here — fail-safe, not
 * fail-open.
 */
export const FACET_ALLOWLIST: Readonly<Record<string, readonly string[]>> = {
  "/archive": ["tag", "discipline", "cursor"],
  "/learning": ["level"],
};

export type NormalizedCacheKey = {
  /** `<host><canonical path>?<sorted facets>` — the string the edge caches under. */
  key: string;
  /** The canonical, locale-prefixed pathname (no query), the origin actually receives. */
  pathname: string;
  /** The locale the path carries, or `null`. */
  locale: Locale | null;
};

/**
 * Collapses `//`, drops a trailing slash (except the root), and lowercases **only** a locale
 * segment. `/BN/archive` and `/bn/archive` therefore normalize to one key, while a case-sensitive
 * slug elsewhere in the path is left alone.
 */
function canonicalPath(pathname: string): string {
  const segments = pathname.split("/").filter(Boolean);
  const head = segments[0];

  if (head !== undefined && isLocale(head.toLowerCase())) {
    segments[0] = head.toLowerCase();
  }

  const collapsed = `/${segments.join("/")}`;
  const locale = parseLocaleFromPath(collapsed);
  const rest = locale === null ? collapsed : collapsed.slice(locale.length + 1);
  const suffix = rest === "" || rest === "/" ? "" : rest;

  if (suffix === "") return locale === null ? "/" : `/${locale}`;

  return `${locale === null ? "" : `/${locale}`}${suffix}`;
}

/** The longest allowlisted route the (locale-stripped) path sits under, or `undefined`. */
function facetRoute(pathname: string): readonly string[] | undefined {
  const locale = parseLocaleFromPath(pathname);
  const stripped = locale === null ? pathname : pathname.slice(locale.length + 1) || "/";

  return Object.entries(FACET_ALLOWLIST)
    .filter(([route]) => stripped === route || stripped.startsWith(`${route}/`))
    .sort(([a], [b]) => b.length - a.length)
    .map(([, params]) => params)[0];
}

/** Normalizes a request URL into the one key its resource has (§4.1). */
export function normalizeCacheKey(input: string | URL): NormalizedCacheKey {
  const url = typeof input === "string" ? new URL(input, "https://placeholder") : input;
  const pathname = canonicalPath(url.pathname);
  const locale = parseLocaleFromPath(pathname);
  const allow = facetRoute(pathname);
  const grouped = new Map<string, string[]>();

  for (const [name, value] of url.searchParams) {
    if (TRACKING_PARAMS.includes(name)) continue;
    if (!allow || !allow.includes(name)) continue;
    grouped.set(name, [...(grouped.get(name) ?? []), value]);
  }

  const facets = [...grouped.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([name, values]) => `${name}=${values.sort().join(",")}`)
    .join("&");
  const host = url.host.toLowerCase();

  return { key: `${host}${pathname}${facets ? `?${facets}` : ""}`, pathname, locale };
}

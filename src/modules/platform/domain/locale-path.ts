import { isLocale, type Locale } from "./locale";

/**
 * The locale lives in the path (`cacheable-public-surface.md` §4.1: "the locale is always in the
 * path, so each language has exactly one representation of a resource") — `/en/archive` and
 * `/bn/archive` are two resources, and neither has a cookieless alias. These two helpers are the
 * whole vocabulary for reading and writing that prefix, so the pathname is parsed in exactly one
 * place instead of by every caller.
 *
 * Both are strict about case: a non-canonical `/BN/archive` is *not* a Bangla resource, it is a
 * misspelling the edge canonicalizes with a redirect (§4.1 keeps case out of the cache key).
 * Accepting it here would quietly create the second representation §4.1 exists to prevent.
 */

/** Returns the locale a pathname is prefixed with, or `null` when it carries no locale segment. */
export function parseLocaleFromPath(pathname: string): Locale | null {
  const [first] = pathname.split("/").slice(1);

  return isLocale(first) ? first : null;
}

/**
 * Prefixes `path` with `locale`. Any existing locale prefix is replaced rather than stacked, so the
 * function is idempotent and safe to apply to a path that is already localized — which is what the
 * language switch needs (switching from `/en/archive` must yield `/bn/archive`, not
 * `/bn/en/archive`).
 */
export function localizePath(locale: Locale, path: string): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  const existing = parseLocaleFromPath(normalized);
  const rest = existing === null ? normalized : normalized.slice(existing.length + 1);
  const suffix = rest === "/" ? "" : rest;

  return `/${locale}${suffix}`;
}

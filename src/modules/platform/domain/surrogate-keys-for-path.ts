import { parseLocaleFromPath } from "./locale-path";
import {
  canonicalSurrogateKeys,
  SURROGATE_KEY_BUILDERS as K,
  type SurrogateKey,
} from "./surrogate-keys";

/**
 * The surrogate keys a public path holds (`cacheable-public-surface.md` §4.2). Derived from the path
 * so the edge needs no sidecar object, and from the one vocabulary in `surrogate-keys.ts` so a key
 * cannot be misspelled in one place. Phase 5's reverse index consumes the same builders.
 */
export function surrogateKeysForPath(pathname: string): SurrogateKey[] {
  const locale = parseLocaleFromPath(pathname);
  const stripped = locale === null ? pathname : pathname.slice(locale.length + 1) || "/";
  const keys: SurrogateKey[] = [];

  if (locale) keys.push(K.chrome(locale));
  if (locale && stripped === "/") keys.push(K.home(locale));

  if (stripped === "/archive") {
    keys.push(K.listArchive());
    if (locale) keys.push(K.listArchiveLang(locale));
  }
  if (stripped.startsWith("/archive/tag/")) {
    const tag = decodeURIComponent(stripped.slice("/archive/tag/".length));
    keys.push(K.listArchive(), K.listArchiveTag(tag), K.taxonomyTag(tag));
    if (locale) keys.push(K.listArchiveLang(locale));
  }
  if (stripped.startsWith("/archive/discipline/")) {
    keys.push(K.listArchive());
    if (locale) keys.push(K.listArchiveLang(locale));
  }
  if (stripped.startsWith("/tags/")) {
    keys.push(K.taxonomyTag(decodeURIComponent(stripped.slice("/tags/".length))));
  }
  if (stripped.startsWith("/categories/")) {
    keys.push(K.taxonomyCategory(decodeURIComponent(stripped.slice("/categories/".length))));
  }
  if (stripped.startsWith("/scholars/")) {
    keys.push(K.author(decodeURIComponent(stripped.slice("/scholars/".length))));
  }

  return canonicalSurrogateKeys(keys);
}

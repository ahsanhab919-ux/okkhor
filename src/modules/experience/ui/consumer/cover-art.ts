const COVER_BY_KEYWORD: readonly [RegExp, string][] = [
  [/quantum|physics|math|compute/i, "/images/scholar-os-cover.webp"],
  [/\b(ai|agi|neural|ml|data|education)\b/i, "/images/archive-neural.webp"],
  [/ocean|atlantic|circulation|amoc|climate|glacial|marine|deep.?sea/i, "/images/archive-ocean.webp"],
  [/\b(bio\w*|genet\w*|neuro\w*|med(ical|icine)?|health\w*)\b/i, "/images/archive-biotech.webp"],
  [/history|archaeo|vellum|manuscript|ling|bangla|script/i, "/images/archive-vellum.webp"],
];

const FALLBACK_COVERS = [
  "/images/archive-hero.webp",
  "/images/scholar-os-cover.webp",
  "/images/archive-vellum.webp",
  "/images/archive-neural.webp",
  "/images/archive-biotech.webp",
] as const;

/**
 * The public CDN origin that fronts the R2 bucket (`§4.5`), or `undefined` when unset so covers stay
 * same-origin. `NEXT_PUBLIC_` is intentional: the resolver runs inside client islands too, so the
 * origin is inlined at build time rather than read from a server-only secret.
 */
export function resolveCoverBaseUrl(): string | undefined {
  const raw = process.env.NEXT_PUBLIC_CDN_BASE_URL?.trim();

  return raw && raw.length > 0 ? raw.replace(/\/+$/, "") : undefined;
}

/** Picks a deterministic local cover image for a research item based on its tags/title/id. */
function pickResearchCover(input: { id: string; title: string; tags: readonly string[] }): string {
  const haystack = `${input.title} ${input.tags.join(" ")}`;

  for (const [pattern, src] of COVER_BY_KEYWORD) {
    if (pattern.test(haystack)) {
      return src;
    }
  }

  let hash = 0;

  for (let i = 0; i < input.id.length; i += 1) {
    hash = (hash * 31 + input.id.charCodeAt(i)) >>> 0;
  }

  return FALLBACK_COVERS[hash % FALLBACK_COVERS.length];
}

/**
 * Resolves a leading-slash public asset path (`/images/…`, `/brand/…`) against the configured CDN
 * origin (`NEXT_PUBLIC_CDN_BASE_URL`), or keeps it same-origin when unset.
 */
export function resolveCdnAssetUrl(
  assetPath: string,
  baseUrl: string | undefined = resolveCoverBaseUrl(),
): string {
  const normalizedBase = baseUrl ? baseUrl.replace(/\/+$/, "") : undefined;

  return normalizedBase ? `${normalizedBase}${assetPath}` : assetPath;
}

/**
 * Resolves a cover to an absolute CDN URL when a base is configured, otherwise the same-origin path.
 * The base defaults to `NEXT_PUBLIC_CDN_BASE_URL`; tests and callers that pass no base are unchanged.
 */
export function resolveResearchCover(
  input: { id: string; title: string; tags: readonly string[] },
  baseUrl: string | undefined = resolveCoverBaseUrl(),
): string {
  return resolveCdnAssetUrl(pickResearchCover(input), baseUrl);
}

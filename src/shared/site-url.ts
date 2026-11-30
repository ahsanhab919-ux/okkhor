const DEFAULT_SITE_URL = "https://okkhor.org";

/**
 * Resolves the canonical public origin for metadata, sitemaps, and robots rules.
 * Falls back safely to https://okkhor.org when unset or malformed.
 */
export function getSiteUrl(): URL {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    process.env.APP_BASE_URL?.trim() ||
    DEFAULT_SITE_URL;

  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed;
    }
  } catch {
    // Fall back to default canonical origin.
  }

  return new URL(DEFAULT_SITE_URL);
}

export function getSiteOrigin(): string {
  return getSiteUrl().origin;
}

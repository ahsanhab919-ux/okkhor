import type { Metadata } from "next";

import { resolveCdnAssetUrl } from "@/src/modules/experience/ui/consumer/cover-art";
import { DEFAULT_LOCALE, LOCALES, type Locale } from "@/src/modules/platform/domain/locale";
import { localizePath } from "@/src/modules/platform/domain/locale-path";

import { getSiteOrigin } from "./site-url";

export const SITE_NAME = "Okkhor";
export const SITE_TITLE = "Okkhor | Learn Create Impact";
export const SITE_DESCRIPTION =
  "Bangla-first research learning platform with scholar onboarding, community discussion, and premium archive discovery.";

/**
 * The default social card, shared by the root shell and every public page's Open Graph / Twitter
 * entry. `NEXT_PUBLIC_CDN_BASE_URL` is resolved once at module scope, exactly as the root layout
 * does, so the metadata builders below never re-read the environment.
 */
export const DEFAULT_OG_IMAGE = {
  url: resolveCdnAssetUrl("/brand/og-default.png"),
  width: 1200,
  height: 630,
  alt: "Okkhor — Learn Create Impact",
} as const;

/**
 * The `hreflang` alternates for one resource: every locale's URL for the same unprefixed path, plus
 * an `x-default` that points at the default locale (`cacheable-public-surface.md` §4.1 — `/en/archive`
 * and `/bn/archive` are two resources that reference each other).
 */
export function languagesFor(path: string): Record<string, string> {
  const origin = getSiteOrigin();
  const languages: Record<string, string> = Object.fromEntries(
    LOCALES.map((locale) => [locale, `${origin}${localizePath(locale, path)}`]),
  );

  languages["x-default"] = `${origin}${localizePath(DEFAULT_LOCALE, path)}`;

  return languages;
}

/** The canonical, locale-prefixed absolute URL of one public resource. */
export function canonicalUrl(locale: Locale, path: string): string {
  return `${getSiteOrigin()}${localizePath(locale, path)}`;
}

type PageMetadataInput = {
  locale: Locale;
  /** The locale-agnostic resource path, e.g. `/archive` or `/archive/${id}`. */
  path: string;
  title: string;
  description?: string;
  imageAlt?: string;
};

/**
 * Builds the shared public-page metadata: `title`/`description`, a canonical URL, the
 * `en`/`bn`/`x-default` `hreflang` alternates, and a complete Open Graph card.
 *
 * The Open Graph object is emitted whole rather than incrementally because Next.js resolves a leaf
 * route's `openGraph` **in place of** the layout's — `resolve-metadata.js` calls `resolveOpenGraph`
 * on the child value alone, it does not deep-merge with the parent. Emitting only `url` here would
 * therefore drop the `type`/`siteName`/`title`/`description`/`images` the root layout defines, so
 * every field is restated.
 */
export function buildPageMetadata({
  locale,
  path,
  title,
  description,
  imageAlt = DEFAULT_OG_IMAGE.alt,
}: PageMetadataInput): Metadata {
  const url = canonicalUrl(locale, path);

  return {
    title,
    description,
    alternates: {
      canonical: url,
      languages: languagesFor(path),
    },
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      url,
      title,
      // Next turns an `openGraph` key that is present-but-undefined into `null` (no tag), which is
      // the same outcome as omitting it, so the spread keeps the card complete without inventing copy.
      ...(description ? { description } : {}),
      images: [
        {
          url: DEFAULT_OG_IMAGE.url,
          width: DEFAULT_OG_IMAGE.width,
          height: DEFAULT_OG_IMAGE.height,
          alt: imageAlt,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      ...(description ? { description } : {}),
      images: [DEFAULT_OG_IMAGE.url],
    },
  };
}

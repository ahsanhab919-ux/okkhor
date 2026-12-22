import type { MetadataRoute } from "next";

import { listPublishedItems } from "@/src/modules/content/application/content-service";
import { listVerifiedScholars } from "@/src/modules/identity/application/auth-service";
import { LOCALES } from "@/src/modules/platform/domain/locale";
import { localizePath } from "@/src/modules/platform/domain/locale-path";
import { getSiteOrigin } from "@/src/shared/site-url";

export const dynamic = "force-dynamic";

type StaticEntry = { path: string; changeFrequency: "daily" | "weekly"; priority: number };

const staticEntries: StaticEntry[] = [
  { path: "/", changeFrequency: "daily", priority: 1 },
  { path: "/archive", changeFrequency: "daily", priority: 0.9 },
  { path: "/scholars", changeFrequency: "weekly", priority: 0.8 },
  { path: "/topics", changeFrequency: "weekly", priority: 0.7 },
  { path: "/privacy", changeFrequency: "weekly", priority: 0.4 },
  { path: "/terms", changeFrequency: "weekly", priority: 0.4 },
  { path: "/refund", changeFrequency: "weekly", priority: 0.4 },
];

/** The `hreflang` alternates for one resource: every locale's URL for the same unprefixed path. */
function languagesFor(origin: string, path: string) {
  return Object.fromEntries(
    LOCALES.map((locale) => [locale, `${origin}${localizePath(locale, path)}`]),
  );
}

/**
 * One entry per locale, each carrying `alternates.languages` so a crawler sees every language of a
 * resource (`cacheable-public-surface.md` §4.1: `/en/archive` and `/bn/archive` are two resources
 * that reference each other).
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = getSiteOrigin();
  const now = new Date();
  const entries: MetadataRoute.Sitemap = [];

  for (const entry of staticEntries) {
    for (const locale of LOCALES) {
      entries.push({
        url: `${origin}${localizePath(locale, entry.path)}`,
        lastModified: now,
        changeFrequency: entry.changeFrequency,
        priority: entry.priority,
        alternates: { languages: languagesFor(origin, entry.path) },
      });
    }
  }

  try {
    const [publishedPage, scholars] = await Promise.all([
      listPublishedItems({ limit: 50 }),
      listVerifiedScholars(100),
    ]);

    for (const item of publishedPage.items) {
      const path = `/archive/${item.id}`;
      const lastModified = new Date(item.publishedAt ?? item.updatedAt);
      for (const locale of LOCALES) {
        entries.push({
          url: `${origin}${localizePath(locale, path)}`,
          lastModified,
          changeFrequency: "weekly",
          priority: 0.8,
          alternates: { languages: languagesFor(origin, path) },
        });
      }
    }

    for (const scholar of scholars) {
      const path = `/u/${scholar.id}`;
      for (const locale of LOCALES) {
        entries.push({
          url: `${origin}${localizePath(locale, path)}`,
          lastModified: now,
          changeFrequency: "monthly",
          priority: 0.6,
          alternates: { languages: languagesFor(origin, path) },
        });
      }
    }
  } catch {
    // Gracefully return static entries when DATABASE_URL is unavailable (e.g. build/CI checks).
    return entries;
  }

  return entries;
}

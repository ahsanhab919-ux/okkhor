import type { MetadataRoute } from "next";

import { listPublishedItems } from "@/src/modules/content/application/content-service";
import { listVerifiedScholars } from "@/src/modules/identity/application/auth-service";
import { getSiteOrigin } from "@/src/shared/site-url";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = getSiteOrigin();
  const now = new Date();

  const staticEntries: MetadataRoute.Sitemap = [
    {
      url: `${origin}/`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${origin}/archive`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${origin}/scholars`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${origin}/topics`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.7,
    },
  ];

  try {
    const [publishedPage, scholars] = await Promise.all([
      listPublishedItems({ limit: 50 }),
      listVerifiedScholars(100),
    ]);

    const archiveEntries: MetadataRoute.Sitemap = publishedPage.items.map((item) => ({
      url: `${origin}/archive/${item.id}`,
      lastModified: new Date(item.publishedAt ?? item.updatedAt),
      changeFrequency: "weekly",
      priority: 0.8,
    }));

    const scholarEntries: MetadataRoute.Sitemap = scholars.map((scholar) => ({
      url: `${origin}/u/${scholar.id}`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.6,
    }));

    return [...staticEntries, ...archiveEntries, ...scholarEntries];
  } catch {
    // Gracefully return static entries when DATABASE_URL is unavailable (e.g. build/CI checks).
    return staticEntries;
  }
}

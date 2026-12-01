import type { MetadataRoute } from "next";

import { getSiteOrigin } from "@/src/shared/site-url";

export default function robots(): MetadataRoute.Robots {
  const origin = getSiteOrigin();

  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/archive", "/archive/", "/scholars", "/topics", "/tags/", "/u/"],
        disallow: [
          "/api/",
          "/admin/",
          "/admin-console/",
          "/scholar-os/",
          "/studio/",
          "/settings/",
          "/inbox",
          "/notifications",
          "/profile",
          "/auth",
        ],
      },
    ],
    sitemap: `${origin}/sitemap.xml`,
    host: origin,
  };
}

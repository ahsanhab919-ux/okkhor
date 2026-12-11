import type { MetadataRoute } from "next";

import { LOCALES } from "@/src/modules/platform/domain/locale";
import { localizePath } from "@/src/modules/platform/domain/locale-path";
import { getSiteOrigin } from "@/src/shared/site-url";

/**
 * The public allow list is localized because every public URL now carries the locale; the staff and
 * api disallows stay **unprefixed** because those surfaces are not part of the locale-in-URL public
 * contract (`cacheable-public-surface.md` §4.1, §7.5).
 */
export default function robots(): MetadataRoute.Robots {
  const origin = getSiteOrigin();
  const allow = LOCALES.flatMap((locale) => [
    `${localizePath(locale, "/")}`,
    `${localizePath(locale, "/archive")}`,
    `${localizePath(locale, "/archive")}/`,
    `${localizePath(locale, "/scholars")}`,
    `${localizePath(locale, "/topics")}`,
    `${localizePath(locale, "/tags")}/`,
    `${localizePath(locale, "/u")}/`,
  ]);

  return {
    rules: [
      {
        userAgent: "*",
        allow,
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

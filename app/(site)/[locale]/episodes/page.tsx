import { permanentRedirect } from "next/navigation";

import { localizePath } from "@/src/modules/platform/domain/locale-path";

import { getLocaleFromParams } from "../../../i18n";

/**
 * The `/episodes` catalog is retired: it duplicated `/archive`, which is now the single Watch
 * surface. The route stays as a permanent server redirect so every existing link keeps working,
 * localized to the visitor's language.
 *
 * Like `/content` (`content/page.tsx`) it is a request-free path: it reads only the locale and takes
 * no per-request server input, so it prerenders as one 308 artifact for every visitor instead of
 * streaming a `200` shell and redirecting client-side. The legacy redirect is also owned by the edge
 * (`gateway/filters/legacy-facet-filter.ts`, §4.1 — *"the edge canonicalizes"*); this route is the
 * fallback for a hit that bypasses the edge.
 */
export default async function EpisodesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const locale = await getLocaleFromParams(params);

  permanentRedirect(localizePath(locale, "/archive"));
}

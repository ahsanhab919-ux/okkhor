import { permanentRedirect } from "next/navigation";

import { localizePath } from "@/src/modules/platform/domain/locale-path";

import { getLocaleFromParams } from "../../../i18n";

/**
 * `/content` was a second public catalogue. IA consolidation (A9) makes `/archive` the one
 * canonical catalogue surface, so this route permanently redirects there.
 *
 * The legacy-URL redirect is owned by the edge (`gateway/filters/legacy-facet-filter.ts`, §4.1 —
 * *"the edge canonicalizes"*), which forwards the old query string to `/archive`. This route is the
 * request-free fallback for a hit that bypasses the edge, so it reads only the locale and takes no
 * per-request server input — which is what lets this Lane B path pass the §10 rendering gate: it
 * prerenders as one artifact for every visitor.
 */
export default async function LegacyContentRedirect({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const locale = await getLocaleFromParams(params);

  permanentRedirect(localizePath(locale, "/archive"));
}

import { permanentRedirect } from "next/navigation";

import { localizePath } from "@/src/modules/platform/domain/locale-path";

import { getLocaleFromParams } from "../../../i18n";

export const dynamic = "force-dynamic";

/**
 * `/content` was a second public catalogue. IA consolidation (A9) makes `/archive` the one
 * canonical catalogue surface, so this route now permanently redirects there — forwarding the
 * query it used to accept so existing links and indexed URLs keep working. The redirect is
 * localized so the target keeps the visitor's language (`cacheable-public-surface.md` §4.1).
 */
export default async function LegacyContentRedirect({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocaleFromParams(params);
  const sp = await searchParams;
  const qs = new URLSearchParams(
    Object.entries(sp).flatMap(([k, v]) =>
      v === undefined ? [] : Array.isArray(v) ? v.map((x) => [k, x]) : [[k, v]],
    ),
  ).toString();
  const target = localizePath(locale, "/archive");

  permanentRedirect(qs ? `${target}?${qs}` : target);
}

import { redirect } from "next/navigation";

import { localizePath } from "@/src/modules/platform/domain/locale-path";

import { getLocaleFromParams } from "../../../i18n";

export const dynamic = "force-dynamic";

/**
 * The `/episodes` catalog is retired: it duplicated `/archive`, which is now the single Watch
 * surface. The route stays as a server redirect so every existing link keeps working, localized to
 * the visitor's language.
 */
export default async function EpisodesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const locale = await getLocaleFromParams(params);
  redirect(localizePath(locale, "/archive"));
}

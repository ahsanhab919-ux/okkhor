import { cookies } from "next/headers";

import { LOCALE_COOKIE, normalizeLocale, type Locale } from "@/src/modules/experience/i18n";
import { buildChromeLabels, publicNavItems } from "@/src/modules/experience/localize";
import type { ChromeLabels, NavItem } from "@/src/modules/experience/site-content";

/**
 * Composition-root helper: resolves the active locale from the request cookie (`ADR-001` — the
 * `app/**` layer is the only composition root). A missing or unsupported cookie falls back to the
 * default locale, so a first-time visitor sees a deterministic language
 * (`bangla-localization-slice.md` §13.3, §13.4 O1).
 */
export async function getLocale(): Promise<Locale> {
  const store = await cookies();

  return normalizeLocale(store.get(LOCALE_COOKIE)?.value);
}

/** The shared chrome copy plus the workspace nav for the active locale, resolved once per request. */
export type ChromeContext = {
  locale: Locale;
  labels: ChromeLabels;
  navItems: NavItem[];
};

/**
 * Resolves the active locale and the shared chrome copy the (client) workspace shell and public top
 * nav consume. The catalog is resolved here, server-side, and only the resulting plain strings reach
 * the islands, so the catalog never enters the client bundle (`ADR-002`, §8).
 */
export async function getChromeContext(): Promise<ChromeContext> {
  const locale = await getLocale();

  return { locale, labels: buildChromeLabels(locale), navItems: publicNavItems(locale) };
}

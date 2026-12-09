import { cookies } from "next/headers";

import { LOCALE_COOKIE, normalizeLocale, type Locale } from "@/src/modules/experience/i18n";

/**
 * Composition-root helper: resolves the active locale from the path parameter (`cacheable-public-
 * surface.md` §7.5). The `(site)` group uses this form; the cookie form below is retained only for
 * `(staff)`, which carries no locale in its path.
 */
export async function getLocaleFromParams(params: Promise<{ locale: string }>): Promise<Locale> {
  const { locale } = await params;

  return normalizeLocale(locale);
}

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

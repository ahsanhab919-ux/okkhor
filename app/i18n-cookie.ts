import { cookies } from "next/headers";

import { LOCALE_COOKIE, normalizeLocale, type Locale } from "@/src/modules/experience/i18n";

/**
 * Composition-root helper: resolves the active locale from the request cookie (`ADR-001` — the
 * `app/**` layer is the only composition root). A missing or unsupported cookie falls back to the
 * default locale, so a first-time visitor sees a deterministic language
 * (`bangla-localization-slice.md` §13.3, §13.4 O1). Only the `(staff)` lane, which carries no locale
 * in its path, uses this cookie form; the cacheable `(site)` graph reads the path via
 * `app/i18n.ts`'s `getLocaleFromParams` and so never reaches `cookies()`.
 */
export async function getLocale(): Promise<Locale> {
  const store = await cookies();

  return normalizeLocale(store.get(LOCALE_COOKIE)?.value);
}

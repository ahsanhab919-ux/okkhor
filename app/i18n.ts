import { normalizeLocale, type Locale } from "@/src/modules/experience/i18n";

/**
 * Composition-root helper: resolves the active locale from the path parameter (`cacheable-public-
 * surface.md` §7.5). The `(site)` group uses this form, so this module stays free of per-request
 * primitives and every page that imports it can stay cacheable. The `(staff)` cookie form
 * (`getLocale`) lives in `app/i18n-cookie.ts`, which only the `(staff)` lane — which carries no
 * locale in its path — imports.
 */
export async function getLocaleFromParams(params: Promise<{ locale: string }>): Promise<Locale> {
  const { locale } = await params;

  return normalizeLocale(locale);
}

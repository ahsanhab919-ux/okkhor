import { bnMessages } from "./messages/bn";
import { enMessages, type MessageKey } from "./messages/en";
import { DEFAULT_LOCALE, type Locale } from "@/src/modules/platform/domain/locale";

export {
  DEFAULT_LOCALE,
  LOCALE_COOKIE,
  LOCALES,
  isLocale,
  normalizeLocale,
} from "@/src/modules/platform/domain/locale";
export type { Locale } from "@/src/modules/platform/domain/locale";
export { localizePath, parseLocaleFromPath } from "@/src/modules/platform/domain/locale-path";
export type { MessageKey } from "./messages/en";

/** Optional interpolation values for a message with `{name}` placeholders. */
export type TranslateParams = Record<string, string | number>;

/** Every locale's catalog, exhaustive over `MessageKey`. */
export const catalogs: Record<Locale, Record<MessageKey, string>> = {
  en: enMessages,
  bn: bnMessages,
};

/**
 * Resolves a message key to its localized string (`bangla-localization-slice.md` §5). A key that is
 * absent at runtime fails loudly (the design keeps copy server-side and the catalogs exhaustive, so
 * this should only ever fire on a genuine gap). `{name}` placeholders are filled from `params`.
 */
export function t(locale: Locale, key: MessageKey, params?: TranslateParams): string {
  const catalog: Record<string, string | undefined> = catalogs[locale];
  const template = catalog[key];

  if (template === undefined) {
    throw new Error(`Missing message for key "${key}" in locale "${locale}".`);
  }

  if (!params) {
    return template;
  }

  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];

    return value === undefined ? match : String(value);
  });
}

/** The default-locale translate, for the few call sites with no request locale in hand. */
export function tDefault(key: MessageKey, params?: TranslateParams): string {
  return t(DEFAULT_LOCALE, key, params);
}

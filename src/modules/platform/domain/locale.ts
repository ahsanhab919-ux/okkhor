/**
 * The supported locales for the member-facing UI (`bangla-localization-slice.md` §5, §13.3). The
 * set is deliberately closed at two — Bangla and English — and the default is `en` so a first-time
 * visitor sees the existing copy unchanged (`bangla-localization-slice.md` §13.4 O4).
 *
 * Owned by `platform`, not `experience` (`module-boundaries.md` §5.2): the locale vocabulary is a
 * cross-cutting concern that the edge (`gateway`), the composition root (`app/**`) and the feature
 * UI all need, and `platform` is the module that exists for exactly that. `experience/i18n`
 * re-exports it so its own consumers keep one import site.
 */
export const LOCALES = ["en", "bn"] as const;

export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "en";

/**
 * The request-scoped cookie that carries the active locale (O1 — a cookie, not a member
 * preference, so no migration is needed). It is read at the composition root (`app/**`) and passed
 * down as plain data. Phase 1 keeps it for the `(staff)` group only (`cacheable-public-surface.md`
 * §7.5); the public surface takes its locale from the path.
 */
export const LOCALE_COOKIE = "okkhor_locale";

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** Coerces an arbitrary cookie value to a supported locale, falling back to the default. */
export function normalizeLocale(value: unknown): Locale {
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

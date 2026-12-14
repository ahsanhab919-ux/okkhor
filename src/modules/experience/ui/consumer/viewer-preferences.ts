import { prefersDarkScheme, resolveTheme, type ShellTheme } from "./theme";

/**
 * The custom property the root reads for the member's base font size (`app/theme.css`). Set on
 * `<html>`; the `html:has(.okhor-shell)` rule consumes it so only the consumer shell scales.
 */
export const FONT_SCALE_PROPERTY = "--okkhor-font-scale";

/**
 * The localStorage mirror of `fontScale`, read by the pre-paint script so a reload paints the
 * member's size instead of the 16px default and then reflowing. The same "mirror for the shell"
 * pattern the brand sting uses (`brand-sign-in-sting.tsx`).
 */
export const FONT_SCALE_STORAGE_KEY = "okkhor_font_scale";

/** The root attribute that turns on the accessibility primitives (high contrast + reduced motion). */
export const SCREEN_READER_ATTRIBUTE = "data-okkhor-a11y";
export const SCREEN_READER_VALUE = "screen-reader";

/** The slider's bounds, mirrored from `updatePreferencesSchema` (`settings-schemas.ts`). */
export const FONT_SCALE_MIN = 12;
export const FONT_SCALE_MAX = 24;
export const FONT_SCALE_DEFAULT = 16;

/** The three member preferences that change how a surface renders, resolved from `/api/settings`. */
export type ViewerViewPreferences = {
  theme: ShellTheme;
  fontScale: number;
  screenReaderOptimized: boolean;
};

/** Clamps an untrusted font size into the slider's range; a non-number falls back to the default. */
export function clampFontScale(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return FONT_SCALE_DEFAULT;

  return Math.min(FONT_SCALE_MAX, Math.max(FONT_SCALE_MIN, Math.round(value)));
}

function readTheme(value: unknown): ShellTheme {
  return value === "light" || value === "dark" || value === "system" ? value : "dark";
}

/**
 * Reads the rendering preferences out of an untrusted `GET /api/settings` payload (`{ preferences }`),
 * defaulting anything missing or malformed. Keeps the client resilient to a partial response.
 */
export function readViewerPreferences(payload: unknown): ViewerViewPreferences {
  const preferences =
    payload && typeof payload === "object" && "preferences" in payload
      ? (payload as { preferences?: unknown }).preferences
      : undefined;
  const record =
    preferences && typeof preferences === "object" ? (preferences as Record<string, unknown>) : {};

  return {
    theme: readTheme(record.theme),
    fontScale: clampFontScale(record.fontScale),
    screenReaderOptimized: record.screenReaderOptimized === true,
  };
}

/**
 * Applies the member's rendering preferences to the document root: the base font size, the
 * accessibility primitives, and the concrete theme class. The pre-paint script owns the first
 * paint; this reconciles it to the stored preference once the member is known (`settings-slice.md`
 * §4), so the three Appearance/Accessibility controls are live rather than inert.
 *
 * The font size is also mirrored to `localStorage` here, because the pre-paint script reads it on
 * the next load before any fetch can resolve; without the mirror a reload would paint 16px and then
 * reflow to the member's size.
 */
export function applyViewerPreferences(
  preferences: ViewerViewPreferences,
  root: HTMLElement = document.documentElement,
): void {
  const fontScale = clampFontScale(preferences.fontScale);
  root.style.setProperty(FONT_SCALE_PROPERTY, `${fontScale}px`);

  try {
    window.localStorage.setItem(FONT_SCALE_STORAGE_KEY, `${fontScale}px`);
  } catch {
    // Storage may be unavailable (private mode, disabled cookies); the value still applies here.
  }

  if (preferences.screenReaderOptimized) {
    root.setAttribute(SCREEN_READER_ATTRIBUTE, SCREEN_READER_VALUE);
  } else {
    root.removeAttribute(SCREEN_READER_ATTRIBUTE);
  }

  const dark = resolveTheme(preferences.theme, prefersDarkScheme()) === "dark";
  root.classList.toggle("dark", dark);
}

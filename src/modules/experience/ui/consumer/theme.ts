export type ShellTheme = "dark" | "light";

/** The non-httpOnly cookie the pre-paint script reads. A display preference, never a credential. */
export const THEME_COOKIE = "okkhor_theme";

/** The guest key kept from the pre-Phase-3 shell, so a visitor's choice survives the upgrade. */
export const GUEST_THEME_KEY = "okkhor_guest_theme";

function normalize(value: string | undefined | null): ShellTheme | undefined {
  return value === "light" || value === "dark" ? value : undefined;
}

/** Reads the theme cookie from `document.cookie` (client only). */
export function readThemeCookie(): ShellTheme | undefined {
  if (typeof document === "undefined") return undefined;
  const match = document.cookie.match(new RegExp(`(?:^|; )${THEME_COOKIE}=([^;]*)`));

  return normalize(match?.[1] ? decodeURIComponent(match[1]) : undefined);
}

/** Writes the theme cookie; `SameSite=Lax` and a year, matching the locale cookie's posture. */
export function writeThemeCookie(theme: ShellTheme): void {
  if (typeof document === "undefined") return;
  document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=31536000; SameSite=Lax`;
}

/** The class the pre-paint script applies to `<html>`, derived once so script and toggle agree. */
export function themeClass(theme: ShellTheme): string {
  return theme === "dark" ? "dark" : "";
}

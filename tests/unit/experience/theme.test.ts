// @vitest-environment jsdom
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import { THEME_SCRIPT } from "@/src/modules/experience/ui/consumer/theme-script";
import {
  GUEST_THEME_KEY,
  THEME_COOKIE,
  readThemeCookie,
  resolveTheme,
  themeClass,
  writeThemeCookie,
} from "@/src/modules/experience/ui/consumer/theme";
import { THEME_SCRIPT_HASH } from "@/src/modules/platform/domain/content-security-policy";

describe("theme helpers", () => {
  it("round-trips the theme cookie", () => {
    writeThemeCookie("light");
    expect(readThemeCookie()).toBe("light");
    document.cookie = `${THEME_COOKIE}=; path=/; max-age=0`;
    expect(readThemeCookie()).toBeUndefined();
  });

  it("round-trips the system theme, which is a stored preference, not only a class", () => {
    writeThemeCookie("system");
    expect(readThemeCookie()).toBe("system");
    document.cookie = `${THEME_COOKIE}=; path=/; max-age=0`;
    expect(readThemeCookie()).toBeUndefined();
  });

  it("maps an unknown cookie value to undefined rather than throwing", () => {
    document.cookie = `${THEME_COOKIE}=purple; path=/`;
    expect(readThemeCookie()).toBeUndefined();
  });

  it("maps the theme to the html class the script applies", () => {
    expect(themeClass("dark")).toBe("dark");
    expect(themeClass("light")).toBe("");
  });

  it("resolves the system theme through prefers-color-scheme, never to the literal string", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(themeClass("system", true)).toBe("dark");
    expect(themeClass("system", false)).toBe("");
    expect(resolveTheme("dark", false)).toBe("dark");
    expect(resolveTheme("light", true)).toBe("light");
  });

  it("keeps the guest key stable across the upgrade", () => {
    expect(GUEST_THEME_KEY).toBe("okkhor_guest_theme");
  });

  it("resolves the stored system preference inside the pre-paint script", () => {
    // The script must not leave the literal "system" in the class list; it resolves via matchMedia.
    expect(THEME_SCRIPT).toContain("prefers-color-scheme: dark");
    expect(THEME_SCRIPT).toContain('t!=="system"');
  });

  it("pins the CSP hash to the static theme script so the two cannot drift", () => {
    expect(THEME_SCRIPT_HASH).toBe(
      "sha256-" + createHash("sha256").update(THEME_SCRIPT).digest("base64"),
    );
  });
});

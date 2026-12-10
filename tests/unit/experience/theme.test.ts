// @vitest-environment jsdom
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import { THEME_SCRIPT } from "@/src/modules/experience/ui/consumer/theme-script";
import {
  GUEST_THEME_KEY,
  THEME_COOKIE,
  readThemeCookie,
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

  it("maps an unknown cookie value to undefined rather than throwing", () => {
    document.cookie = `${THEME_COOKIE}=purple; path=/`;
    expect(readThemeCookie()).toBeUndefined();
  });

  it("maps the theme to the html class the script applies", () => {
    expect(themeClass("dark")).toBe("dark");
    expect(themeClass("light")).toBe("");
  });

  it("keeps the guest key stable across the upgrade", () => {
    expect(GUEST_THEME_KEY).toBe("okkhor_guest_theme");
  });

  it("pins the CSP hash to the static theme script so the two cannot drift", () => {
    expect(THEME_SCRIPT_HASH).toBe(
      "sha256-" + createHash("sha256").update(THEME_SCRIPT).digest("base64"),
    );
  });
});

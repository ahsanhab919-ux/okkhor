// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  applyViewerPreferences,
  clampFontScale,
  FONT_SCALE_DEFAULT,
  FONT_SCALE_MAX,
  FONT_SCALE_MIN,
  FONT_SCALE_PROPERTY,
  FONT_SCALE_STORAGE_KEY,
  readViewerPreferences,
  SCREEN_READER_ATTRIBUTE,
  SCREEN_READER_VALUE,
} from "@/src/modules/experience/ui/consumer/viewer-preferences";

function stubPrefersDark(matches: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute(SCREEN_READER_ATTRIBUTE);
  document.documentElement.classList.remove("dark");
  document.documentElement.style.removeProperty(FONT_SCALE_PROPERTY);
  window.localStorage.clear();
});

describe("clampFontScale", () => {
  it("clamps into the slider's range and falls back on a non-number", () => {
    expect(clampFontScale(18)).toBe(18);
    expect(clampFontScale(FONT_SCALE_MIN - 10)).toBe(FONT_SCALE_MIN);
    expect(clampFontScale(FONT_SCALE_MAX + 10)).toBe(FONT_SCALE_MAX);
    expect(clampFontScale(17.6)).toBe(18);
    expect(clampFontScale("18")).toBe(FONT_SCALE_DEFAULT);
    expect(clampFontScale(undefined)).toBe(FONT_SCALE_DEFAULT);
    expect(clampFontScale(Number.NaN)).toBe(FONT_SCALE_DEFAULT);
  });
});

describe("readViewerPreferences", () => {
  it("reads the three rendering preferences out of a settings payload", () => {
    expect(
      readViewerPreferences({
        preferences: { theme: "light", fontScale: 20, screenReaderOptimized: true },
      }),
    ).toEqual({ theme: "light", fontScale: 20, screenReaderOptimized: true });
  });

  it("defaults anything missing or malformed rather than throwing", () => {
    expect(readViewerPreferences(null)).toEqual({
      theme: "dark",
      fontScale: FONT_SCALE_DEFAULT,
      screenReaderOptimized: false,
    });
    expect(readViewerPreferences({ preferences: { theme: "hologram", fontScale: "big" } })).toEqual({
      theme: "dark",
      fontScale: FONT_SCALE_DEFAULT,
      screenReaderOptimized: false,
    });
  });

  it("keeps the stored system theme, so the caller can resolve it against the OS", () => {
    expect(readViewerPreferences({ preferences: { theme: "system" } }).theme).toBe("system");
  });
});

describe("applyViewerPreferences", () => {
  it("sets the base font size, mirrors it for the pre-paint script, and toggles the theme class", () => {
    stubPrefersDark(false);

    applyViewerPreferences({ theme: "light", fontScale: 22, screenReaderOptimized: false });

    expect(document.documentElement.style.getPropertyValue(FONT_SCALE_PROPERTY)).toBe("22px");
    expect(window.localStorage.getItem(FONT_SCALE_STORAGE_KEY)).toBe("22px");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(document.documentElement.hasAttribute(SCREEN_READER_ATTRIBUTE)).toBe(false);
  });

  it("turns the screen-reader primitives on and resolves a system theme through the OS", () => {
    stubPrefersDark(true);

    applyViewerPreferences({ theme: "system", fontScale: 16, screenReaderOptimized: true });

    expect(document.documentElement.getAttribute(SCREEN_READER_ATTRIBUTE)).toBe(SCREEN_READER_VALUE);
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });

  it("removes the primitives again when the preference is turned back off", () => {
    stubPrefersDark(true);
    applyViewerPreferences({ theme: "dark", fontScale: 16, screenReaderOptimized: true });
    expect(document.documentElement.hasAttribute(SCREEN_READER_ATTRIBUTE)).toBe(true);

    applyViewerPreferences({ theme: "dark", fontScale: 16, screenReaderOptimized: false });
    expect(document.documentElement.hasAttribute(SCREEN_READER_ATTRIBUTE)).toBe(false);
  });
});

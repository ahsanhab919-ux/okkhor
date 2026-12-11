// @vitest-environment node
import { describe, expect, it } from "vitest";

import type { Locale } from "@/src/modules/experience/i18n";
import { localizePath, parseLocaleFromPath } from "@/src/modules/platform/domain/locale-path";

describe("parseLocaleFromPath", () => {
  it.each<[string, Locale]>([
    ["/bn/archive", "bn"],
    ["/bn", "bn"],
    ["/en", "en"],
    ["/en/archive/cursor", "en"],
  ])("reads the leading locale segment of %s", (pathname, locale) => {
    expect(parseLocaleFromPath(pathname)).toBe(locale);
  });

  it.each<[string, string | null]>([
    ["/", null],
    ["", null],
    ["/archive", null],
    ["/scholars", null],
    ["/bnish/archive", null],
    ["/bengali", null],
  ])("returns null for %s, which carries no locale prefix", (pathname, expected) => {
    expect(parseLocaleFromPath(pathname)).toBe(expected);
  });

  it("does not accept a non-canonical case, which the edge canonicalizes instead", () => {
    expect(parseLocaleFromPath("/BN/archive")).toBeNull();
  });
});

describe("localizePath", () => {
  it.each<[Locale, string, string]>([
    ["en", "/", "/en"],
    ["bn", "/", "/bn"],
    ["en", "/archive", "/en/archive"],
    ["bn", "/archive", "/bn/archive"],
    ["bn", "/topics", "/bn/topics"],
  ])("prefixes %s onto %s", (locale, path, expected) => {
    expect(localizePath(locale, path)).toBe(expected);
  });

  it("replaces an existing locale prefix rather than stacking a second one", () => {
    expect(localizePath("bn", "/en/archive")).toBe("/bn/archive");
    expect(localizePath("en", "/bn/archive")).toBe("/en/archive");
  });

  it("is idempotent when the path already carries the target locale", () => {
    expect(localizePath("bn", "/bn")).toBe("/bn");
    expect(localizePath("en", "/en/archive")).toBe("/en/archive");
  });

  it("tolerates a path that is missing its leading slash", () => {
    expect(localizePath("en", "archive")).toBe("/en/archive");
  });

  it("round-trips with parseLocaleFromPath", () => {
    expect(parseLocaleFromPath(localizePath("bn", "/archive"))).toBe("bn");
    expect(parseLocaleFromPath(localizePath("en", "/"))).toBe("en");
  });
});

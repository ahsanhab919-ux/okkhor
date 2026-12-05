import { describe, expect, it } from "vitest";

import {
  bundledCommonPasswords,
  isCommonPassword,
  normalizePasswordForComparison,
} from "@/src/modules/identity/domain/common-passwords";

describe("common-password denylist", () => {
  it("flags a known bundled entry", () => {
    expect(isCommonPassword("password1")).toBe(true);
    expect(isCommonPassword("123456789")).toBe(true);
  });

  it("compares case-insensitively", () => {
    expect(isCommonPassword("PASSWORD1")).toBe(true);
    expect(isCommonPassword("Password1")).toBe(true);
  });

  it("folds Unicode with NFKC before comparing", () => {
    expect(normalizePasswordForComparison("ＰＡＳＳＷＯＲＤ１")).toBe("password1");
    expect(isCommonPassword("ＰＡＳＳＷＯＲＤ１")).toBe(true);
  });

  it("does not trim leading or trailing whitespace", () => {
    expect(normalizePasswordForComparison(" pass ")).toBe(" pass ");
    expect(isCommonPassword(" password1 ")).toBe(false);
  });

  it("accepts a high-entropy password that is not in the list", () => {
    expect(isCommonPassword("gT7$mQ2pLw9vXz")).toBe(false);
  });

  it("bundles exactly 10000 entries", () => {
    expect(bundledCommonPasswords.size).toBe(10000);
  });

  it("bundles only normalized entries that satisfy the length policy", () => {
    for (const entry of bundledCommonPasswords) {
      expect(entry.length).toBeGreaterThanOrEqual(8);
      expect(entry.length).toBeLessThanOrEqual(128);
      expect(entry).toBe(entry.normalize("NFKC").toLowerCase());
    }
  });
});

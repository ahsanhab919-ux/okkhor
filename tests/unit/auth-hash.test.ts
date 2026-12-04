import { constantTimeEqualsHex, hashOpaqueToken } from "@/src/modules/identity/domain/auth-hash";

describe("constant-time hex compare", () => {
  it("is true for equal digests", () => {
    expect(constantTimeEqualsHex(hashOpaqueToken("a"), hashOpaqueToken("a"))).toBe(true);
  });

  it("is false for a differing digest of equal length", () => {
    expect(constantTimeEqualsHex(hashOpaqueToken("a"), hashOpaqueToken("b"))).toBe(false);
  });

  it("is false for a length mismatch", () => {
    expect(constantTimeEqualsHex("abcd", "abcdef")).toBe(false);
  });

  it("is false when either input is empty or is not hex", () => {
    expect(constantTimeEqualsHex("", hashOpaqueToken("a"))).toBe(false);
    expect(constantTimeEqualsHex(hashOpaqueToken("a"), "")).toBe(false);
    expect(constantTimeEqualsHex("zzzz", "zzzz")).toBe(false);
  });
});

import {
  buildOtpAuthUri,
  decodeBase32,
  encodeBase32,
  generateTotpCode,
  generateTotpSecret,
  verifyTotpCode,
} from "@/src/modules/identity/domain/totp";

// The RFC 6238 SHA-1 seed: the ASCII string "12345678901234567890" (`totp.test.ts` uses the
// published 8-digit vectors and takes the last six digits, which is the 6-digit derivation).
const RFC_SECRET = encodeBase32(Buffer.from("12345678901234567890", "ascii"));

describe("TOTP primitives — WP-C", () => {
  it("matches the RFC 6238 SHA-1 test vectors (6-digit derivation)", () => {
    const vectors: { at: number; code: string }[] = [
      { at: 59, code: "287082" },
      { at: 1111111109, code: "081804" },
      { at: 1111111111, code: "050471" },
      { at: 1234567890, code: "005924" },
      { at: 2000000000, code: "279037" },
      { at: 20000000000, code: "353130" },
    ];

    for (const vector of vectors) {
      expect(generateTotpCode(RFC_SECRET, { at: vector.at })).toBe(vector.code);
    }
  });

  it("round-trips base32 and ignores case/spacing/padding on decode", () => {
    const buffer = Buffer.from("okkhor-admin-totp", "utf8");

    expect(decodeBase32(encodeBase32(buffer))).toEqual(buffer);
    expect(decodeBase32(encodeBase32(buffer).toLowerCase())).toEqual(buffer);
    expect(decodeBase32(encodeBase32(buffer) + "====")).toEqual(buffer);
  });

  it("generates a fresh 20-byte secret", () => {
    const secret = generateTotpSecret();

    expect(decodeBase32(secret)).toHaveLength(20);
    expect(generateTotpSecret()).not.toBe(secret);
  });

  it("builds a well-formed otpauth URI", () => {
    const uri = buildOtpAuthUri({
      secret: RFC_SECRET,
      accountName: "admin@okkhor.test",
      issuer: "Okkhor",
    });

    expect(uri.startsWith("otpauth://totp/Okkhor%3A")).toBe(true);
    expect(uri).toContain(`secret=${RFC_SECRET}`);
    expect(uri).toContain("issuer=Okkhor");
    expect(uri).toContain("digits=6");
    expect(uri).toContain("period=30");
  });

  it("accepts a ±1 step skew and rejects ±2", () => {
    const at = 1_700_000_000;
    const code = generateTotpCode(RFC_SECRET, { at });

    expect(verifyTotpCode(RFC_SECRET, code, { at })).toEqual({ valid: true, step: Math.floor(at / 30) });
    expect(verifyTotpCode(RFC_SECRET, code, { at: at + 30 }).valid).toBe(true);
    expect(verifyTotpCode(RFC_SECRET, code, { at: at - 30 }).valid).toBe(true);
    expect(verifyTotpCode(RFC_SECRET, code, { at: at + 60 }).valid).toBe(false);
    expect(verifyTotpCode(RFC_SECRET, code, { at: at - 60 }).valid).toBe(false);
  });

  it("rejects a malformed code", () => {
    expect(verifyTotpCode(RFC_SECRET, "12345").valid).toBe(false);
    expect(verifyTotpCode(RFC_SECRET, "abcdef").valid).toBe(false);
  });
});

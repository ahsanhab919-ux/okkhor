import {
  decryptTotpSecret,
  encryptTotpSecret,
  generateRecoveryCodes,
  normalizeRecoveryCode,
} from "@/src/modules/identity/domain/admin-totp";

describe("admin TOTP secret protection and recovery codes — WP-C", () => {
  it("round-trips a secret through AES-256-GCM", () => {
    const secret = "JBSWY3DPEHPK3PXP";

    const payload = encryptTotpSecret(secret);

    expect(payload.split(":")).toHaveLength(3);
    expect(decryptTotpSecret(payload)).toBe(secret);
  });

  it("uses a fresh iv so the same secret never encrypts identically twice", () => {
    const secret = "JBSWY3DPEHPK3PXP";

    expect(encryptTotpSecret(secret)).not.toBe(encryptTotpSecret(secret));
  });

  it("rejects a tampered ciphertext or tag", () => {
    const payload = encryptTotpSecret("JBSWY3DPEHPK3PXP");
    const [iv, tag, ciphertext] = payload.split(":");
    const flipped = `${ciphertext.slice(0, -2)}${ciphertext.slice(-2) === "00" ? "11" : "00"}`;

    expect(() => decryptTotpSecret(`${iv}:${tag}:${flipped}`)).toThrow();
    expect(() => decryptTotpSecret(`${iv}:${tag.slice(0, -2)}00:${ciphertext}`)).toThrow();
    expect(() => decryptTotpSecret("not-a-payload")).toThrow();
  });

  it("mints ten unique, well-formed recovery codes", () => {
    const codes = generateRecoveryCodes(10);

    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);

    for (const code of codes) {
      expect(code).toMatch(/^[A-Z2-7]{5}-[A-Z2-7]{5}$/);
    }
  });

  it("normalizes a recovery code case- and separator-insensitively", () => {
    expect(normalizeRecoveryCode("abcde-FGHIJ")).toBe("ABCDEFGHIJ");
    expect(normalizeRecoveryCode("ABCDE FGHIJ")).toBe("ABCDEFGHIJ");
  });
});

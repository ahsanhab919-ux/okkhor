import { describe, expect, it } from "vitest";

import {
  VERIFICATION_CODE_LENGTH,
  generateVerificationCode,
} from "@/src/modules/identity/domain/auth-codes";

describe("verification codes", () => {
  it("issues a 6-digit numeric code", () => {
    expect(VERIFICATION_CODE_LENGTH).toBe(6);

    for (let draw = 0; draw < 50; draw += 1) {
      expect(generateVerificationCode()).toMatch(/^\d{6}$/);
    }
  });

  it("does not return one constant across a sample", () => {
    const codes = new Set(Array.from({ length: 50 }, () => generateVerificationCode()));

    expect(codes.size).toBeGreaterThan(1);
  });
});

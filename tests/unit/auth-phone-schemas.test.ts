import {
  phoneEnrollmentSchema,
  phoneVerificationConfirmSchema,
} from "@/src/modules/identity/domain/auth-schemas";

describe("phone verification schemas", () => {
  it("normalizes a local Bangladesh number to E.164", () => {
    expect(phoneEnrollmentSchema.parse({ phoneNumber: "01712345678" })).toEqual({
      phoneNumber: "+8801712345678",
    });
  });

  it("accepts an already-normalized number", () => {
    expect(phoneEnrollmentSchema.parse({ phoneNumber: "+8801712345678" })).toEqual({
      phoneNumber: "+8801712345678",
    });
  });

  it("rejects an empty or malformed number", () => {
    expect(phoneEnrollmentSchema.safeParse({ phoneNumber: "" }).success).toBe(false);
    expect(phoneEnrollmentSchema.safeParse({ phoneNumber: "not-a-phone" }).success).toBe(false);
  });

  it("accepts exactly six digits for the confirm code", () => {
    expect(phoneVerificationConfirmSchema.parse({ code: "123456" })).toEqual({ code: "123456" });
    expect(phoneVerificationConfirmSchema.safeParse({ code: "12345" }).success).toBe(false);
    expect(phoneVerificationConfirmSchema.safeParse({ code: "abcdef" }).success).toBe(false);
  });
});

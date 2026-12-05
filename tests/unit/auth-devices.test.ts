// @vitest-environment node
import {
  generateDeviceId,
  hashDeviceId,
  maskDestination,
} from "@/src/modules/identity/domain/auth-devices";
import { signStepUpToken, verifyStepUpToken } from "@/src/modules/identity/domain/auth-jwt";
import { loginStepUpConfirmSchema } from "@/src/modules/identity/domain/auth-schemas";

describe("device helpers", () => {
  it("hashes a device id with sha256 hex, deterministically", () => {
    expect(hashDeviceId("device-abc")).toBe(hashDeviceId("device-abc"));
    expect(hashDeviceId("device-abc")).toMatch(/^[0-9a-f]{64}$/);
    expect(hashDeviceId("device-abc")).not.toBe("device-abc");
  });

  it("generates a distinct opaque 256-bit base64url device id", () => {
    const id = generateDeviceId();

    expect(generateDeviceId()).not.toBe(id);
    expect(Buffer.from(id, "base64url")).toHaveLength(32);
  });

  it("masks an email and a phone number without echoing the raw value", () => {
    expect(maskDestination("ahsan@example.com")).toBe("a•••@example.com");
    expect(maskDestination("+8801712345678")).toBe("••••5678");
  });
});

describe("step-up token", () => {
  it("round-trips the user id", async () => {
    const token = await signStepUpToken("user-1");

    await expect(verifyStepUpToken(token)).resolves.toEqual({ userId: "user-1" });
  });

  it("rejects a value that is not a signed step-up token", async () => {
    await expect(verifyStepUpToken("not-a-token")).rejects.toBeDefined();
  });
});

describe("login step-up confirm schema", () => {
  it("accepts exactly six digits and rejects anything else", () => {
    expect(loginStepUpConfirmSchema.parse({ code: "123456" })).toEqual({ code: "123456" });
    expect(loginStepUpConfirmSchema.safeParse({ code: "12345" }).success).toBe(false);
    expect(loginStepUpConfirmSchema.safeParse({ code: "abcdef" }).success).toBe(false);
  });
});

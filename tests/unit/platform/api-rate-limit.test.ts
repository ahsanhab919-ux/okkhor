import { describe, expect, it } from "vitest";

import { AUTH_RATE_LIMITS, enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import { API_RATE_LIMITS, enforceApiRateLimitResponse } from "@/src/modules/platform/application/api-rate-limit";

describe("rate limiting hardening", () => {
  it("enforces fail-closed auth rate limit on profilePinVerify", async () => {
    expect(AUTH_RATE_LIMITS.profilePinVerify.onStoreFailure).toBe("fail-closed");
    const subject = `pin-test-${Date.now()}`;
    const limit = AUTH_RATE_LIMITS.profilePinVerify.limit;

    for (let i = 0; i < limit; i += 1) {
      await enforceAuthRateLimit("profilePinVerify", subject);
    }

    await expect(enforceAuthRateLimit("profilePinVerify", subject)).rejects.toMatchObject({
      code: "AUTH_RATE_LIMITED",
      status: 429,
    });
  });

  it("returns 429 with Retry-After once scholarApply exceeds its budget", async () => {
    const subject = `scholar-apply-${Date.now()}`;
    const limit = API_RATE_LIMITS.scholarApply.limit;

    for (let i = 0; i < limit; i += 1) {
      const res = await enforceApiRateLimitResponse("scholarApply", subject);
      expect(res).toBeNull();
    }

    const blocked = await enforceApiRateLimitResponse("scholarApply", subject);
    expect(blocked).not.toBeNull();
    expect(blocked?.status).toBe(429);
    expect(blocked?.headers.get("retry-after")).toBe(String(API_RATE_LIMITS.scholarApply.windowSeconds));
  });
});

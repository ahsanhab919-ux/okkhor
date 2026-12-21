import { describe, expect, it } from "vitest";

import { API_RATE_LIMITS, enforceApiRateLimitResponse } from "@/src/modules/platform/application/api-rate-limit";

describe("enforceApiRateLimitResponse", () => {
  it("allows up to the configured limit and returns 429 with Retry-After once exceeded", async () => {
    const subject = `pin-test-${Date.now()}`;
    const limit = API_RATE_LIMITS.profilePinVerify.limit;

    for (let i = 0; i < limit; i += 1) {
      const res = await enforceApiRateLimitResponse("profilePinVerify", subject);
      expect(res).toBeNull();
    }

    const blocked = await enforceApiRateLimitResponse("profilePinVerify", subject);
    expect(blocked).not.toBeNull();
    expect(blocked?.status).toBe(429);
    expect(blocked?.headers.get("retry-after")).toBe(String(API_RATE_LIMITS.profilePinVerify.windowSeconds));
  });
});

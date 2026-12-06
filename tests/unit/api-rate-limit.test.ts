// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  API_RATE_LIMITS,
  RateLimitError,
  enforceApiRateLimit,
} from "@/src/modules/platform/application/api-rate-limit";
import { resetEphemeralStoreForTesting } from "@/src/modules/platform/infrastructure/ephemeral-store";

beforeEach(() => {
  resetEphemeralStoreForTesting();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.resetModules();
  vi.doUnmock("@/src/modules/platform/infrastructure/ephemeral-store");
});

describe("enforceApiRateLimit", () => {
  it("allows requests up to the scope budget and rejects the one past it", async () => {
    const budget = API_RATE_LIMITS.write.limit;

    for (let attempt = 0; attempt < budget; attempt += 1) {
      await expect(enforceApiRateLimit("write", "user-1")).resolves.toBeUndefined();
    }

    await expect(enforceApiRateLimit("write", "user-1")).rejects.toBeInstanceOf(RateLimitError);
  });

  it("meters each identifier against its own budget", async () => {
    const budget = API_RATE_LIMITS.report.limit;

    for (let attempt = 0; attempt < budget; attempt += 1) {
      await enforceApiRateLimit("report", "user-1");
    }

    await expect(enforceApiRateLimit("report", "user-2")).resolves.toBeUndefined();
    await expect(enforceApiRateLimit("report", "user-1")).rejects.toBeInstanceOf(RateLimitError);
  });

  it("fails open when the ephemeral store is unavailable (ADR-005)", async () => {
    vi.resetModules();
    vi.doMock("@/src/modules/platform/infrastructure/ephemeral-store", () => ({
      getEphemeralStore: () => ({
        increment: () => Promise.reject(new Error("redis is unreachable")),
      }),
    }));

    const { enforceApiRateLimit: enforce } = await import(
      "@/src/modules/platform/application/api-rate-limit"
    );

    await expect(enforce("write", "user-1")).resolves.toBeUndefined();
  });

  it("declares every scope fail-open with a positive budget", () => {
    const scopes = Object.keys(API_RATE_LIMITS);

    expect(scopes.length).toBeGreaterThan(0);

    for (const rule of Object.values(API_RATE_LIMITS)) {
      expect(rule.onStoreFailure).toBe("degrade");
      expect(rule.limit).toBeGreaterThan(0);
      expect(rule.windowSeconds).toBeGreaterThan(0);
    }
  });

  it("carries the 429 status and RATE_LIMITED code on the thrown error", async () => {
    const budget = API_RATE_LIMITS.upload.limit;

    for (let attempt = 0; attempt < budget; attempt += 1) {
      await enforceApiRateLimit("upload", "user-1");
    }

    await expect(enforceApiRateLimit("upload", "user-1")).rejects.toMatchObject({
      code: "RATE_LIMITED",
      status: 429,
    });
  });
});

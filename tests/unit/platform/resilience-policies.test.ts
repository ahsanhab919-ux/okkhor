// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("DEPENDENCY_POLICIES", () => {
  it("reuses the email adapter's historical 10s default", async () => {
    const { DEPENDENCY_POLICIES } = await import(
      "@/src/modules/platform/resilience/application/policies"
    );

    expect(DEPENDENCY_POLICIES.email.timeoutMs).toBe(10_000);
  });

  it("reads a timeout override from the adapter's environment variable", async () => {
    vi.stubEnv("NOTIFICATION_EMAIL_TIMEOUT_MS", "999");

    const { DEPENDENCY_POLICIES } = await import(
      "@/src/modules/platform/resilience/application/policies"
    );

    expect(DEPENDENCY_POLICIES.email.timeoutMs).toBe(999);
  });

  it("keeps the default when the override is not a positive number", async () => {
    vi.stubEnv("NOTIFICATION_EMAIL_TIMEOUT_MS", "0");

    const { DEPENDENCY_POLICIES } = await import(
      "@/src/modules/platform/resilience/application/policies"
    );

    expect(DEPENDENCY_POLICIES.email.timeoutMs).toBe(10_000);
  });

  it("gives every wrapped dependency a positive timeout and concurrency width", async () => {
    const { DEPENDENCY_POLICIES } = await import(
      "@/src/modules/platform/resilience/application/policies"
    );

    const policies = Object.values(DEPENDENCY_POLICIES);

    expect(policies).toHaveLength(8);

    for (const policy of policies) {
      expect(policy.timeoutMs).toBeGreaterThan(0);
      expect(policy.maxConcurrent).toBeGreaterThan(0);
      expect(policy.failureThreshold).toBeGreaterThan(0);
      expect(policy.cooldownMs).toBeGreaterThan(0);
    }
  });
});

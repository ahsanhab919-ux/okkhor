import { describe, expect, it, vi } from "vitest";

import { getAuthSecret } from "@/src/modules/identity/domain/auth-config";

describe("getAuthSecret", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("returns the configured secret", () => {
    vi.stubEnv("AUTH_JWT_SECRET", "a".repeat(40));

    expect(getAuthSecret()).toBe("a".repeat(40));
  });

  it("throws when no secret is configured outside production", () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("AUTH_JWT_SECRET", "");

    expect(() => getAuthSecret()).toThrow(/AUTH_JWT_SECRET is required/);
  });

  it("requires at least 32 characters in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_JWT_SECRET", "too-short");

    expect(() => getAuthSecret()).toThrow(/at least 32 characters/);
  });
});

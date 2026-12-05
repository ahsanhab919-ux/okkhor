import {
  AUTH_RATE_LIMITS,
  enforceAuthRateLimit,
} from "@/src/modules/identity/application/auth-rate-limit";
import { resetEphemeralStoreForTesting } from "@/src/modules/platform/infrastructure/ephemeral-store";

describe("auth rate limit", () => {
  beforeEach(() => {
    resetEphemeralStoreForTesting();
    delete process.env.EPHEMERAL_STORAGE_DRIVER;
    delete process.env.REDIS_URL;
  });

  afterEach(() => {
    resetEphemeralStoreForTesting();
  });

  it("allows attempts up to the window budget and rejects the next one", async () => {
    const { limit } = AUTH_RATE_LIMITS.login;
    const identifier = "203.0.113.7";

    for (let attempt = 0; attempt < limit; attempt += 1) {
      await expect(enforceAuthRateLimit("login", identifier)).resolves.toBeUndefined();
    }

    await expect(enforceAuthRateLimit("login", identifier)).rejects.toMatchObject({
      code: "AUTH_RATE_LIMITED",
      status: 429,
    });
  });

  it("counts each identifier separately", async () => {
    const { limit } = AUTH_RATE_LIMITS.login;

    for (let attempt = 0; attempt < limit; attempt += 1) {
      await enforceAuthRateLimit("login", "203.0.113.7");
    }

    await expect(enforceAuthRateLimit("login", "203.0.113.8")).resolves.toBeUndefined();
  });

  it("fails closed for authentication scopes when the ephemeral store is unavailable", async () => {
    process.env.EPHEMERAL_STORAGE_DRIVER = "redis";
    delete process.env.REDIS_URL;

    await expect(enforceAuthRateLimit("login", "203.0.113.9")).rejects.toMatchObject({
      code: "AUTH_RATE_LIMITED",
      status: 429,
    });
  });

  it("fails closed for the refresh scope when the ephemeral store is unavailable", async () => {
    process.env.EPHEMERAL_STORAGE_DRIVER = "redis";
    delete process.env.REDIS_URL;

    await expect(enforceAuthRateLimit("refresh", "203.0.113.9")).rejects.toMatchObject({
      code: "AUTH_RATE_LIMITED",
      status: 429,
    });
  });

  it("fails closed for the login step-up request scope when the ephemeral store is unavailable", async () => {
    process.env.EPHEMERAL_STORAGE_DRIVER = "redis";
    delete process.env.REDIS_URL;

    await expect(enforceAuthRateLimit("loginStepUpRequest", "member@example.com")).rejects.toMatchObject({
      code: "AUTH_RATE_LIMITED",
      status: 429,
    });
  });

  it("fails closed for the login step-up confirm scope when the ephemeral store is unavailable", async () => {
    process.env.EPHEMERAL_STORAGE_DRIVER = "redis";
    delete process.env.REDIS_URL;

    await expect(enforceAuthRateLimit("loginStepUpConfirm", "member@example.com")).rejects.toMatchObject({
      code: "AUTH_RATE_LIMITED",
      status: 429,
    });
  });

  it("fails closed for the email-verify request scope when the ephemeral store is unavailable", async () => {
    process.env.EPHEMERAL_STORAGE_DRIVER = "redis";
    delete process.env.REDIS_URL;

    await expect(enforceAuthRateLimit("emailVerifyRequest", "203.0.113.10")).rejects.toMatchObject({
      code: "AUTH_RATE_LIMITED",
      status: 429,
    });
  });

  it("fails closed for the email-verify confirm scope when the ephemeral store is unavailable", async () => {
    process.env.EPHEMERAL_STORAGE_DRIVER = "redis";
    delete process.env.REDIS_URL;

    await expect(enforceAuthRateLimit("emailVerifyConfirm", "203.0.113.11")).rejects.toMatchObject({
      code: "AUTH_RATE_LIMITED",
      status: 429,
    });
  });

  it("fails closed for the phone-verify request scope when the ephemeral store is unavailable", async () => {
    process.env.EPHEMERAL_STORAGE_DRIVER = "redis";
    delete process.env.REDIS_URL;

    await expect(enforceAuthRateLimit("phoneVerifyRequest", "203.0.113.12")).rejects.toMatchObject({
      code: "AUTH_RATE_LIMITED",
      status: 429,
    });
  });

  it("fails closed for the phone-verify confirm scope when the ephemeral store is unavailable", async () => {
    process.env.EPHEMERAL_STORAGE_DRIVER = "redis";
    delete process.env.REDIS_URL;

    await expect(enforceAuthRateLimit("phoneVerifyConfirm", "203.0.113.13")).rejects.toMatchObject({
      code: "AUTH_RATE_LIMITED",
      status: 429,
    });
  });
});

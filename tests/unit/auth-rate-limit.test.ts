import {
  AUTH_RATE_LIMITS,
  assertTotpHandleNotBurned,
  enforceAuthRateLimit,
  recordAdminTotpFailure,
} from "@/src/modules/identity/application/auth-rate-limit";
import { ADMIN_TOTP_MAX_FAILED_ATTEMPTS } from "@/src/modules/identity/domain/auth-config";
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

  it("allows a TOTP handle that has not yet burned, and refuses one at the failure threshold", async () => {
    const handle = "signed-admin-totp-handle";

    await expect(assertTotpHandleNotBurned(handle)).resolves.toBeUndefined();

    for (let miss = 0; miss < ADMIN_TOTP_MAX_FAILED_ATTEMPTS - 1; miss += 1) {
      expect(await recordAdminTotpFailure(handle)).toBe(false);
    }

    // One miss short of the threshold the handle is still redeemable.
    await expect(assertTotpHandleNotBurned(handle)).resolves.toBeUndefined();

    expect(await recordAdminTotpFailure(handle)).toBe(true);

    // The fifth miss burned it; the handle is refused server-side regardless of origin.
    await expect(assertTotpHandleNotBurned(handle)).rejects.toMatchObject({
      code: "AUTH_VERIFICATION_INVALID",
      status: 401,
    });
  });

  it("keys the TOTP burn counter per handle", async () => {
    for (let miss = 0; miss < ADMIN_TOTP_MAX_FAILED_ATTEMPTS; miss += 1) {
      await recordAdminTotpFailure("burned-handle");
    }

    await expect(assertTotpHandleNotBurned("fresh-handle")).resolves.toBeUndefined();
  });

  it("fails closed when the ephemeral store is unavailable while checking a TOTP handle", async () => {
    process.env.EPHEMERAL_STORAGE_DRIVER = "redis";
    delete process.env.REDIS_URL;

    await expect(assertTotpHandleNotBurned("signed-admin-totp-handle")).rejects.toMatchObject({
      code: "AUTH_RATE_LIMITED",
      status: 429,
    });
  });

  it("fails closed for ownerStaffMutation when the ephemeral store is unavailable (P1-2)", async () => {
    process.env.EPHEMERAL_STORAGE_DRIVER = "redis";
    delete process.env.REDIS_URL;

    await expect(enforceAuthRateLimit("ownerStaffMutation", "owner-1:127.0.0.1")).rejects.toMatchObject({
      code: "AUTH_RATE_LIMITED",
      status: 429,
    });
  });
});

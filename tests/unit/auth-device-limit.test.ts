// @vitest-environment node
import {
  confirmLoginStepUp,
  loginUser,
  provisionUser,
  registerUser,
} from "@/src/modules/identity/application/auth-service";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { getAuthRepository } from "@/src/modules/identity/infrastructure/auth-repository";
import { getAuthStore, resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import {
  getLastNotificationMessageForTesting,
  resetLogNotificationChannelForTesting,
} from "@/src/modules/platform/infrastructure/log-notification-channel";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

const CREDENTIALS = {
  email: "member@okkhor.test",
  password: "Sup3rSecret!pass",
  displayName: "Member One",
  locale: "en" as const,
};

/** The 6-digit code from the most recent delivery, for the step-up confirm. */
function lastDeliveredCode(): string {
  const body = getLastNotificationMessageForTesting()?.body ?? "";
  const match = body.match(/\b\d{6}\b/);

  if (!match) {
    throw new Error("No verification code was delivered.");
  }

  return match[0];
}

beforeEach(() => {
  resetAuthStoreForTesting();
  resetLogNotificationChannelForTesting();
});

describe("sign-in device rules", () => {
  it("classifies and persists a device created at registration", async () => {
    const grant = await registerUser(
      { ...CREDENTIALS, email: "new@okkhor.test" },
      { deviceContext: { userAgent: IPHONE, lastIp: "103.230.45.67" }, resolveDeviceLimit: async () => 5 },
    );

    const devices = await getAuthRepository().listDevicesByUserId(grant.user.id);
    expect(devices[0]).toMatchObject({
      deviceType: "phone",
      deviceName: "iPhone",
      userAgent: IPHONE,
      lastIp: "103.230.45.67",
    });
    expect(devices[0]?.firstSeenAt).toBe(devices[0]?.createdAt);
  });

  it("rejects a new device once the plan's device cap is reached", async () => {
    await provisionUser(CREDENTIALS, { deviceHash: hashDeviceId("token-1") });

    await expect(
      loginUser(
        { email: CREDENTIALS.email, password: CREDENTIALS.password },
        {
          deviceHash: hashDeviceId("token-2"),
          resolveDeviceLimit: async () => 1,
        },
      ),
    ).rejects.toMatchObject({ code: "AUTH_DEVICE_LIMIT_REACHED" });
  });

  it("enforces the device cap on the first sign-in of an unverified member", async () => {
    const provisioned = await provisionUser(CREDENTIALS, { deviceHash: hashDeviceId("token-1") });
    // An email change clears the stamp (2b §6.5), the only way an existing member is unverified; the
    // branch that mints the session must still carry `resolveDeviceLimit` or the cap is bypassed here.
    getAuthStore().usersById.get(provisioned.user.id)!.emailVerifiedAt = undefined;

    await expect(
      loginUser(
        { email: CREDENTIALS.email, password: CREDENTIALS.password },
        { deviceHash: hashDeviceId("token-2"), resolveDeviceLimit: async () => 1 },
      ),
    ).rejects.toMatchObject({ code: "AUTH_DEVICE_LIMIT_REACHED" });
  });

  it("captures the UA and IP for a device trusted on an unverified member's sign-in", async () => {
    const provisioned = await provisionUser(CREDENTIALS, { deviceHash: hashDeviceId("token-1") });
    getAuthStore().usersById.get(provisioned.user.id)!.emailVerifiedAt = undefined;

    const result = await loginUser(
      { email: CREDENTIALS.email, password: CREDENTIALS.password },
      {
        deviceHash: hashDeviceId("token-2"),
        deviceContext: { userAgent: IPHONE, lastIp: "103.230.45.67" },
        resolveDeviceLimit: async () => 5,
      },
    );

    expect(result.status).toBe("email_unverified");
    const devices = await getAuthRepository().listDevicesByUserId(provisioned.user.id);
    const fresh = devices.find((device) => device.deviceHash === hashDeviceId("token-2"));
    expect(fresh).toMatchObject({ userAgent: IPHONE, lastIp: "103.230.45.67" });
  });

  it("always lets an already-remembered device sign in (OD4 grandfathering)", async () => {
    const hash = hashDeviceId("token-1");
    await provisionUser(CREDENTIALS, { deviceHash: hash });

    const result = await loginUser(
      { email: CREDENTIALS.email, password: CREDENTIALS.password },
      { deviceHash: hash, resolveDeviceLimit: async () => 1 },
    );

    expect(result.status).toBe("authenticated");
  });

  it("applies no gate when the caller supplies no limit", async () => {
    await provisionUser(CREDENTIALS, { deviceHash: hashDeviceId("token-1") });

    const result = await loginUser(
      { email: CREDENTIALS.email, password: CREDENTIALS.password },
      { deviceHash: hashDeviceId("token-2") },
    );

    expect(result.status).toBe("step_up_required");
  });

  it("captures the UA and IP of a device trusted through the step-up confirm", async () => {
    const provisioned = await provisionUser(CREDENTIALS, { deviceHash: hashDeviceId("seed") });
    const challenge = await loginUser({ email: CREDENTIALS.email, password: CREDENTIALS.password });
    if (challenge.status !== "step_up_required") throw new Error("expected step-up");

    await confirmLoginStepUp(
      challenge.stepUpToken,
      { code: lastDeliveredCode() },
      {
        deviceHash: hashDeviceId("fresh"),
        deviceContext: { userAgent: IPHONE, lastIp: "103.230.45.67" },
        resolveDeviceLimit: async () => 5,
      },
    );

    const devices = await getAuthRepository().listDevicesByUserId(provisioned.user.id);
    const fresh = devices.find((device) => device.deviceHash === hashDeviceId("fresh"));

    expect(fresh).toMatchObject({ userAgent: IPHONE, lastIp: "103.230.45.67", deviceType: "phone" });
  });

  it("never exceeds the plan's device cap when many new devices confirm sign-in at once", async () => {
    const provisioned = await provisionUser(CREDENTIALS, { deviceHash: hashDeviceId("seed") });
    const challenge = await loginUser({ email: CREDENTIALS.email, password: CREDENTIALS.password });
    if (challenge.status !== "step_up_required") throw new Error("expected step-up");
    const code = lastDeliveredCode();

    // Six concurrent confirms each present a distinct new device against a cap of two; the seed
    // device already holds one slot, so whatever the interleaving the stored count must not pass two.
    const outcomes = await Promise.all(
      Array.from({ length: 6 }, (_, index) =>
        confirmLoginStepUp(
          challenge.stepUpToken,
          { code },
          { deviceHash: hashDeviceId(`racing-${index}`), resolveDeviceLimit: async () => 2 },
        )
          .then(() => "admitted" as const)
          .catch(() => "refused" as const),
      ),
    );

    const devices = await getAuthRepository().listDevicesByUserId(provisioned.user.id);
    expect(devices.length).toBeLessThanOrEqual(2);
    expect(outcomes).toContain("refused");
  });
});

// @vitest-environment node
import { loginUser, provisionUser, registerUser } from "@/src/modules/identity/application/auth-service";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { getAuthRepository } from "@/src/modules/identity/infrastructure/auth-repository";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

const CREDENTIALS = {
  email: "member@okkhor.test",
  password: "Sup3rSecret!pass",
  displayName: "Member One",
  locale: "en" as const,
};

beforeEach(() => {
  resetAuthStoreForTesting();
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
});

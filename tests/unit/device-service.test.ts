import {
  listDevices,
  renameDevice,
  revokeAllOtherDevices,
  revokeDevice,
} from "@/src/modules/identity/application/device-service";
import type { AuthDeviceRecord, AuthSessionRecord } from "@/src/modules/identity/domain/auth-types";
import {
  getMemoryAuthRepository,
  resetAuthStoreForTesting,
} from "@/src/modules/identity/infrastructure/auth-store";

function device(overrides: Partial<AuthDeviceRecord> & { id: string }): AuthDeviceRecord {
  return {
    userId: "u-1",
    deviceHash: `hash-${overrides.id}`,
    createdAt: "2026-01-01T00:00:00.000Z",
    lastSeenAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function session(overrides: Partial<AuthSessionRecord> & { id: string }): AuthSessionRecord {
  return {
    userId: "u-1",
    familyId: overrides.id,
    audience: "member",
    refreshTokenHash: "hash",
    createdAt: "2026-01-01T00:00:00.000Z",
    lastSeenAt: "2026-01-01T00:00:00.000Z",
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    ...overrides,
  };
}

describe("device service", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
  });

  it("lists devices newest-seen first, with type, masked IP and the current marker", async () => {
    const repo = getMemoryAuthRepository();
    await repo.createDevice(
      device({
        id: "d-1",
        lastSeenAt: "2026-01-01T00:00:00.000Z",
        deviceType: "phone",
        deviceName: "iPhone",
        lastIp: "103.230.45.67",
      }),
    );
    await repo.createDevice(
      device({ id: "d-2", lastSeenAt: "2026-03-01T00:00:00.000Z", deviceType: "computer" }),
    );

    const list = await listDevices("u-1", "d-2");

    expect(list.map((item) => item.id)).toEqual(["d-2", "d-1"]);
    expect(list[0]).toMatchObject({ deviceType: "computer", isCurrent: true });
    expect(list[1]).toMatchObject({
      deviceType: "phone",
      name: "iPhone",
      lastIp: "103.230.·.·",
      isCurrent: false,
    });
  });

  it("renames the caller's device and refuses another member's device", async () => {
    const repo = getMemoryAuthRepository();
    await repo.createDevice(device({ id: "d-1", userId: "u-1" }));
    await repo.createDevice(device({ id: "d-9", userId: "u-2" }));

    const renamed = await renameDevice({ id: "u-1" }, "d-1", "  Living room TV  ");
    expect(renamed.name).toBe("Living room TV");

    await expect(renameDevice({ id: "u-1" }, "d-9", "Nope")).rejects.toMatchObject({
      code: "AUTH_DEVICE_NOT_FOUND",
    });
    await expect(renameDevice({ id: "u-1" }, "d-1", "   ")).rejects.toMatchObject({
      code: "AUTH_VALIDATION_FAILED",
    });
  });

  it("revokes a device, ending its sessions and deleting the row", async () => {
    const repo = getMemoryAuthRepository();
    await repo.createDevice(device({ id: "d-1" }));
    await repo.createSession(session({ id: "s-1", deviceId: "d-1" }));
    await repo.createSession(session({ id: "s-2", deviceId: "d-2" }));

    await revokeDevice({ id: "u-1" }, "d-1");

    expect(await repo.getDeviceById("d-1")).toBeUndefined();
    expect((await repo.getSessionById("s-1"))?.revokedAt).toBeTruthy();
    expect((await repo.getSessionById("s-2"))?.revokedAt).toBeFalsy();
  });

  it("revokes every other device but keeps the current one", async () => {
    const repo = getMemoryAuthRepository();
    await repo.createDevice(device({ id: "d-1" }));
    await repo.createDevice(device({ id: "d-2" }));
    await repo.createSession(session({ id: "s-1", deviceId: "d-1" }));
    await repo.createSession(session({ id: "s-2", deviceId: "d-2" }));

    const result = await revokeAllOtherDevices({ id: "u-1" }, "d-2");

    expect(result.revoked).toBeGreaterThanOrEqual(1);
    expect(await repo.getDeviceById("d-2")).toBeDefined();
    expect(await repo.getDeviceById("d-1")).toBeUndefined();
    expect((await repo.getSessionById("s-1"))?.revokedAt).toBeTruthy();
    expect((await repo.getSessionById("s-2"))?.revokedAt).toBeFalsy();
  });

  it("revokes other families even without a device id, and keeps the current one", async () => {
    const repo = getMemoryAuthRepository();
    await repo.createDevice(device({ id: "d-2" }));
    await repo.createSession(session({ id: "s-current", deviceId: "d-2" }));
    // A session with no device id (its own family). The previous per-row check silently skipped it.
    await repo.createSession(session({ id: "s-orphan" }));

    const result = await revokeAllOtherDevices({ id: "u-1" }, "d-2");

    expect(result.revoked).toBe(1);
    expect((await repo.getSessionById("s-orphan"))?.revokedAt).toBeTruthy();
    expect((await repo.getSessionById("s-current"))?.revokedAt).toBeFalsy();
  });
});

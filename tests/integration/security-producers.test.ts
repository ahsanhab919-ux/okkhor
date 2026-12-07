import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  notifyNewDeviceSignIn,
  notifyPasswordChanged,
  notifyPasswordResetRequested,
} from "@/app/api/security/notify-producers";
import {
  getMemoryNotificationRepository,
  resetNotificationStoreForTesting,
} from "@/src/modules/notifications/infrastructure/notification-store";
import { createDefaultPreferences } from "@/src/modules/settings/domain/settings-config";
import {
  getMemorySettingsRepository,
  resetSettingsStoreForTesting,
} from "@/src/modules/settings/infrastructure/settings-store";

async function seedPreferences(
  userId: string,
  patch: Partial<ReturnType<typeof createDefaultPreferences>> = {},
) {
  await getMemorySettingsRepository().upsertPreferences({
    ...createDefaultPreferences(userId, new Date().toISOString()),
    ...patch,
  });
}

async function rowsFor(recipientId: string) {
  return getMemoryNotificationRepository().listNotifications(recipientId, { limit: 100 });
}

describe("security notify-producers", () => {
  beforeEach(() => {
    resetNotificationStoreForTesting();
    resetSettingsStoreForTesting();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("creates exactly one security_new_device row in the security category", async () => {
    await seedPreferences("u1");

    await notifyNewDeviceSignIn("u1", { deviceId: "dev-1", deviceName: "Chrome on macOS" });

    const rows = await rowsFor("u1");

    expect(rows).toHaveLength(1);
    expect(rows[0].type).toBe("security_new_device");
    expect(rows[0].category).toBe("security");
  });

  it("still creates a security row when notifySecurity is off (transactional, D9)", async () => {
    await seedPreferences("u1", { notifySecurity: false });

    await notifyNewDeviceSignIn("u1", { deviceId: "dev-2", deviceName: "Safari" });

    const rows = await rowsFor("u1");

    expect(rows).toHaveLength(1);
    expect(rows[0].type).toBe("security_new_device");
  });

  it("does not create a second row for the same device dedupe key", async () => {
    await seedPreferences("u1");

    await notifyNewDeviceSignIn("u1", { deviceId: "dev-3", deviceName: "Firefox" });
    await notifyNewDeviceSignIn("u1", { deviceId: "dev-3", deviceName: "Firefox" });

    const rows = await rowsFor("u1");

    expect(rows).toHaveLength(1);
  });

  it("records a password change and a reset request as security rows", async () => {
    await seedPreferences("u2");

    await notifyPasswordChanged("u2");
    await notifyPasswordResetRequested("u2");

    const rows = await rowsFor("u2");
    const types = rows.map((row) => row.type).sort();

    expect(types).toEqual(["security_password_changed", "security_reset_requested"]);
    expect(rows.every((row) => row.category === "security")).toBe(true);
  });

  it("swallows a persistence failure without throwing", async () => {
    vi.spyOn(getMemoryNotificationRepository(), "createNotification").mockRejectedValueOnce(
      new Error("boom"),
    );

    await expect(notifyPasswordChanged("u3")).resolves.toBeUndefined();
  });
});

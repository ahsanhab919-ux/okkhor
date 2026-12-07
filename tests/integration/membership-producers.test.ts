import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { notifyMembershipActivated } from "@/app/api/membership/notify-producers";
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

describe("membership notify-producers", () => {
  beforeEach(() => {
    resetNotificationStoreForTesting();
    resetSettingsStoreForTesting();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("creates exactly one membership_activated row in the membership category", async () => {
    await seedPreferences("u1");

    await notifyMembershipActivated("u1", { planCode: "scholar-year", planLabel: "Scholar" });

    const rows = await rowsFor("u1");

    expect(rows).toHaveLength(1);
    expect(rows[0].type).toBe("membership_activated");
    expect(rows[0].category).toBe("membership");
  });

  it("is muted when notifyMembership is off (discretionary category)", async () => {
    await seedPreferences("u1", { notifyMembership: false });

    await notifyMembershipActivated("u1", { planCode: "scholar-year", planLabel: "Scholar" });

    expect(await rowsFor("u1")).toHaveLength(0);
  });
});

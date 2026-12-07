import { beforeEach, describe, expect, it, vi } from "vitest";

import { resolveNotificationDelivery } from "@/app/api/notification-preferences";
import type { NotificationDestination } from "@/src/modules/platform/domain/notification-types";
import type { MemberPreferences } from "@/src/modules/settings/domain/settings-types";
import {
  getMemorySettingsRepository,
  resetSettingsStoreForTesting,
} from "@/src/modules/settings/infrastructure/settings-store";

const destination: NotificationDestination = {
  email: "member@example.com",
  phoneNumber: "+8801712345678",
};

async function savePreferences(userId: string, overrides: Partial<MemberPreferences> = {}) {
  await getMemorySettingsRepository().upsertPreferences({
    userId,
    theme: "dark",
    fontScale: 16,
    emailDispatch: true,
    systemPush: true,
    weeklyRoundups: false,
    screenReaderOptimized: false,
    notifySecurity: true,
    notifyMembership: true,
    notifyContent: true,
    notifyCommunity: true,
    notifySessions: true,
    brandSound: true,
    updatedAt: "2026-11-29T00:00:00.000Z",
    ...overrides,
  });
}

describe("notification preference gate", () => {
  beforeEach(() => {
    resetSettingsStoreForTesting();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("delivers unchanged when the member has never saved any preferences", async () => {
    expect(await resolveNotificationDelivery("u-unsaved", "content_approved", destination)).toEqual({
      deliver: true,
      destination,
    });
  });

  it("delivers unchanged when both channel flags are on", async () => {
    await savePreferences("u-on", { emailDispatch: true, systemPush: true });

    expect(await resolveNotificationDelivery("u-on", "content_approved", destination)).toEqual({ deliver: true, destination });
  });

  it("suppresses the row when the member's system push is off", async () => {
    await savePreferences("u-muted-push", { systemPush: false });

    expect(await resolveNotificationDelivery("u-muted-push", "content_approved", destination)).toEqual({
      deliver: false,
      destination,
    });
  });

  it("drops the email contact point when the member's email dispatch is off", async () => {
    await savePreferences("u-muted-email", { emailDispatch: false });

    const delivery = await resolveNotificationDelivery("u-muted-email", "content_approved", destination);

    expect(delivery.deliver).toBe(true);
    expect(delivery.destination).toEqual({ phoneNumber: destination.phoneNumber });
    expect(delivery.destination?.email).toBeUndefined();
  });

  it("leaves an email-only destination with no contact point when email dispatch is off", async () => {
    await savePreferences("u-email-only", { emailDispatch: false });

    const emailOnly: NotificationDestination = { email: "member@example.com" };

    expect(await resolveNotificationDelivery("u-email-only", "content_approved", emailOnly)).toEqual({
      deliver: true,
      destination: {},
    });
  });

  it("leaves a destination without an email untouched when email dispatch is off", async () => {
    await savePreferences("u-phone-only", { emailDispatch: false });

    const phoneOnly: NotificationDestination = { phoneNumber: "+8801712345678" };

    expect(await resolveNotificationDelivery("u-phone-only", "content_approved", phoneOnly)).toEqual({
      deliver: true,
      destination: phoneOnly,
    });
  });

  it("keeps delivery when no destination was resolved", async () => {
    await savePreferences("u-no-destination", { emailDispatch: false });

    expect(await resolveNotificationDelivery("u-no-destination", "content_approved", undefined)).toEqual({
      deliver: true,
      destination: undefined,
    });
  });

  it("fails open and logs when the preferences read throws", async () => {
    vi.spyOn(getMemorySettingsRepository(), "getPreferences").mockRejectedValue(new Error("store down"));

    expect(await resolveNotificationDelivery("u-error", "content_approved", destination)).toEqual({ deliver: true, destination });
    expect(console.error).toHaveBeenCalled();
  });
});

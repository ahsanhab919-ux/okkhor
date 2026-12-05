import { beforeEach, describe, expect, it, vi } from "vitest";

import { resolveNotificationDelivery } from "@/app/api/notification-preferences";
import { createDefaultPreferences } from "@/src/modules/settings/domain/settings-config";
import {
  getMemorySettingsRepository,
  resetSettingsStoreForTesting,
} from "@/src/modules/settings/infrastructure/settings-store";

async function seed(prefs: Partial<ReturnType<typeof createDefaultPreferences>>) {
  resetSettingsStoreForTesting();
  await getMemorySettingsRepository().upsertPreferences({
    ...createDefaultPreferences("u1", new Date().toISOString()),
    ...prefs,
  });
}

describe("resolveNotificationDelivery — category gating", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("delivers a security notice even with every category toggle off (D9)", async () => {
    await seed({ notifySecurity: false, notifyContent: false, systemPush: true });
    const result = await resolveNotificationDelivery("u1", "security_new_device", { email: "a@b.c" });
    expect(result.deliver).toBe(true);
  });

  it("mutes a content notification when notifyContent is off", async () => {
    await seed({ notifyContent: false });
    const result = await resolveNotificationDelivery("u1", "content_approved", { email: "a@b.c" });
    expect(result.deliver).toBe(false);
  });

  it("delivers a content notification when notifyContent is on", async () => {
    await seed({ notifyContent: true });
    const result = await resolveNotificationDelivery("u1", "content_approved", { email: "a@b.c" });
    expect(result.deliver).toBe(true);
  });

  it("mutes a community notification when notifyCommunity is off", async () => {
    await seed({ notifyCommunity: false });
    const result = await resolveNotificationDelivery("u1", "reply_posted", { email: "a@b.c" });
    expect(result.deliver).toBe(false);
  });

  it("mutes a session notification when notifySessions is off", async () => {
    await seed({ notifySessions: false });
    const result = await resolveNotificationDelivery("u1", "session_confirmed", { email: "a@b.c" });
    expect(result.deliver).toBe(false);
  });

  it("mutes a membership notification when notifyMembership is off", async () => {
    await seed({ notifyMembership: false });
    const result = await resolveNotificationDelivery("u1", "membership_activated", { email: "a@b.c" });
    expect(result.deliver).toBe(false);
  });

  it("never mutes an announcement (no toggle)", async () => {
    await seed({ notifyContent: false, notifyCommunity: false });
    const result = await resolveNotificationDelivery("u1", "announcement", { email: "a@b.c" });
    expect(result.deliver).toBe(true);
  });

  it("still clips email when emailDispatch is off", async () => {
    await seed({ emailDispatch: false });
    const result = await resolveNotificationDelivery("u1", "content_approved", { email: "a@b.c" });
    expect(result.deliver).toBe(true);
    expect(result.destination?.email).toBeUndefined();
  });

  it("fails open when a toggle is absent (a legacy stored row)", async () => {
    resetSettingsStoreForTesting();
    const base = createDefaultPreferences("u1", new Date().toISOString());
    const legacy = { ...base } as Record<string, unknown>;
    delete legacy.notifyContent;
    await getMemorySettingsRepository().upsertPreferences(legacy as typeof base);

    const result = await resolveNotificationDelivery("u1", "content_approved", { email: "a@b.c" });
    expect(result.deliver).toBe(true);
  });
});

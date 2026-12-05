import { createDefaultPreferences } from "@/src/modules/settings/domain/settings-config";
import { updatePreferencesSchema } from "@/src/modules/settings/domain/settings-schemas";
import {
  getMemorySettingsRepository,
  resetSettingsStoreForTesting,
} from "@/src/modules/settings/infrastructure/settings-store";

describe("per-category notification preferences", () => {
  it("defaults every category toggle on", () => {
    const prefs = createDefaultPreferences("u1", "2026-12-05T00:00:00.000Z");
    expect(prefs).toMatchObject({
      notifySecurity: true,
      notifyMembership: true,
      notifyContent: true,
      notifyCommunity: true,
      notifySessions: true,
    });
  });

  it("accepts the five toggles in a partial update", () => {
    const parsed = updatePreferencesSchema.parse({ notifyContent: false });
    expect(parsed.notifyContent).toBe(false);
  });

  it("round-trips the toggles through the memory repository", async () => {
    resetSettingsStoreForTesting();
    const repo = getMemorySettingsRepository();
    await repo.upsertPreferences({
      ...createDefaultPreferences("u2", "2026-12-05T00:00:00.000Z"),
      notifySessions: false,
    });
    const stored = await repo.getPreferences("u2");
    expect(stored?.notifySessions).toBe(false);
    expect(stored?.notifyContent).toBe(true);
  });

  it("carries all five category toggles on the entity", () => {
    const prefs = createDefaultPreferences("u3", "2026-12-05T00:00:00.000Z");

    for (const key of [
      "notifySecurity",
      "notifyMembership",
      "notifyContent",
      "notifyCommunity",
      "notifySessions",
    ] as const) {
      expect(typeof prefs[key]).toBe("boolean");
    }
  });
});

describe("brand sound preference", () => {
  it("defaults on — the sting follows the member's own sign-in gesture", () => {
    const prefs = createDefaultPreferences("u1", "2026-12-05T00:00:00.000Z");
    expect(prefs.brandSound).toBe(true);
  });

  it("accepts the toggle in a partial update", () => {
    const parsed = updatePreferencesSchema.parse({ brandSound: false });
    expect(parsed.brandSound).toBe(false);
  });

  it("round-trips through the memory repository", async () => {
    resetSettingsStoreForTesting();
    const repo = getMemorySettingsRepository();
    await repo.upsertPreferences({
      ...createDefaultPreferences("u4", "2026-12-05T00:00:00.000Z"),
      brandSound: false,
    });
    const stored = await repo.getPreferences("u4");
    expect(stored?.brandSound).toBe(false);
  });
});

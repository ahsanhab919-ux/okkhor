import { beforeEach, describe, expect, it } from "vitest";

import {
  getPreferences,
  parseUpdatePreferencesInput,
  updatePreferences,
} from "@/src/modules/settings/application/settings-service";
import { createDefaultPreferences } from "@/src/modules/settings/domain/settings-config";
import { SettingsError } from "@/src/modules/settings/domain/settings-errors";
import { updatePreferencesSchema } from "@/src/modules/settings/domain/settings-schemas";
import type { SettingsActor } from "@/src/modules/settings/domain/settings-types";
import {
  getMemorySettingsRepository,
  resetSettingsStoreForTesting,
} from "@/src/modules/settings/infrastructure/settings-store";

const member: SettingsActor = { id: "u-member", roles: ["learner"] };
const other: SettingsActor = { id: "u-other", roles: ["scholar"] };

describe("settings domain rules", () => {
  it("requires at least one preference to update", () => {
    expect(() => updatePreferencesSchema.parse({})).toThrow();
    expect(updatePreferencesSchema.parse({ theme: "light" })).toEqual({ theme: "light" });
  });

  it("accepts only the module's own preferences and strips unknown keys", () => {
    expect(updatePreferencesSchema.parse({ fontScale: 18, unexpected: true })).toEqual({ fontScale: 18 });
  });

  it("bounds the font scale to 12–24 whole pixels", () => {
    expect(updatePreferencesSchema.parse({ fontScale: 12 }).fontScale).toBe(12);
    expect(updatePreferencesSchema.parse({ fontScale: 24 }).fontScale).toBe(24);
    expect(() => updatePreferencesSchema.parse({ fontScale: 11 })).toThrow();
    expect(() => updatePreferencesSchema.parse({ fontScale: 25 })).toThrow();
    expect(() => updatePreferencesSchema.parse({ fontScale: 16.5 })).toThrow();
  });

  it("rejects an unknown theme", () => {
    expect(() => updatePreferencesSchema.parse({ theme: "sepia" })).toThrow();
  });

  it("converts a schema failure into a 400 SETTINGS_VALIDATION_FAILED", () => {
    expect(() => parseUpdatePreferencesInput({})).toThrow(SettingsError);
    expect(() => parseUpdatePreferencesInput({})).toThrow(
      expect.objectContaining({ code: "SETTINGS_VALIDATION_FAILED", status: 400 }),
    );
  });
});

describe("settings service", () => {
  beforeEach(() => {
    resetSettingsStoreForTesting();
  });

  it("returns the module defaults for a member who has never saved", async () => {
    const preferences = await getPreferences(member);
    const expected = createDefaultPreferences(member.id, preferences.updatedAt);

    expect(preferences).toEqual(expected);
    expect(preferences.theme).toBe("dark");
    expect(preferences.fontScale).toBe(16);
    expect(preferences.emailDispatch).toBe(true);
    expect(preferences.weeklyRoundups).toBe(false);
    expect(preferences.autoReconcilePayments).toBe(false);
  });

  it("keeps the automatic payment check off by default and round-trips the opt-in", async () => {
    expect((await getPreferences(member)).autoReconcilePayments).toBe(false);

    const updated = await updatePreferences(member, { autoReconcilePayments: true });

    expect(updated.autoReconcilePayments).toBe(true);
    expect((await getPreferences(member)).autoReconcilePayments).toBe(true);
  });

  it("merges a partial update over the stored preferences", async () => {
    await updatePreferences(member, { theme: "light", fontScale: 20 });

    const updated = await updatePreferences(member, { weeklyRoundups: true });

    expect(updated.theme).toBe("light");
    expect(updated.fontScale).toBe(20);
    expect(updated.weeklyRoundups).toBe(true);
    // Unmentioned preferences keep their prior value.
    expect(updated.emailDispatch).toBe(true);
    expect(updated.systemPush).toBe(true);
    expect(updated.screenReaderOptimized).toBe(false);
  });

  it("scopes preferences to the acting member", async () => {
    await updatePreferences(member, { theme: "light" });
    await updatePreferences(other, { theme: "system" });

    expect((await getPreferences(member)).theme).toBe("light");
    expect((await getPreferences(other)).theme).toBe("system");
  });

  it("rejects a payload with no preferences", async () => {
    await expect(updatePreferences(member, {})).rejects.toMatchObject({
      code: "SETTINGS_VALIDATION_FAILED",
      status: 400,
    });
  });
});

describe("settings memory repository", () => {
  beforeEach(() => {
    resetSettingsStoreForTesting();
  });

  it("upserts by user id and reads it back", async () => {
    const repository = getMemorySettingsRepository();

    expect(await repository.getPreferences("u-1")).toBeUndefined();

    const stored = await repository.upsertPreferences(
      createDefaultPreferences("u-1", "2026-01-01T00:00:00.000Z"),
    );

    expect(stored.userId).toBe("u-1");

    await repository.upsertPreferences({
      ...createDefaultPreferences("u-1", "2026-02-01T00:00:00.000Z"),
      theme: "light",
    });

    const readBack = await repository.getPreferences("u-1");

    expect(readBack?.theme).toBe("light");
    expect(readBack?.updatedAt).toBe("2026-02-01T00:00:00.000Z");
  });
});

import { beforeEach, describe, expect, it } from "vitest";

import {
  createMemberProfile,
  deleteMemberProfile,
  listMemberProfiles,
  updateMemberProfile,
} from "@/src/modules/identity/application/member-profiles-service";
import { maxProfilesForTier } from "@/src/modules/identity/domain/member-profiles";
import { resetMemberProfilesForTesting } from "@/src/modules/identity/infrastructure/member-profiles-repository";

describe("member multi-profile service", () => {
  beforeEach(() => {
    resetMemberProfilesForTesting();
  });

  it("enforces tier-based profile limits (mobile=1, standard=3, premium=5)", async () => {
    expect(maxProfilesForTier("mobile")).toBe(1);
    expect(maxProfilesForTier("standard")).toBe(3);
    expect(maxProfilesForTier("premium")).toBe(5);

    const { profiles, maxProfiles } = await listMemberProfiles("u-1", "Ahsan", "standard");
    expect(maxProfiles).toBe(3);
    expect(profiles).toHaveLength(1);
    expect(profiles[0].isDefault).toBe(true);

    const p2 = await createMemberProfile("u-1", "Ahsan", "standard", {
      name: "Research Partner",
      avatarKey: "ocean",
      isKids: false,
      preferredDevices: ["mobile", "desktop", "web", "tv"],
    });
    expect(p2.preferredDevices).toEqual(["mobile", "desktop", "web", "tv"]);

    await createMemberProfile("u-1", "Ahsan", "standard", {
      name: "Kids",
      isKids: true,
      preferredDevices: ["mobile", "tv"],
    });

    await expect(
      createMemberProfile("u-1", "Ahsan", "standard", { name: "Fourth" }),
    ).rejects.toThrow(/allows up to 3/);
  });

  it("updates preferred devices and prevents deleting the primary profile", async () => {
    const { profiles } = await listMemberProfiles("u-2", "Tariq", "premium");
    const primary = profiles[0];

    const updated = await updateMemberProfile("u-2", primary.id, {
      preferredDevices: ["mobile", "desktop", "web", "tv"],
    });
    expect(updated.preferredDevices).toEqual(["mobile", "desktop", "web", "tv"]);

    await expect(deleteMemberProfile("u-2", primary.id)).rejects.toThrow(
      /primary profile cannot be deleted/,
    );

    const secondary = await createMemberProfile("u-2", "Tariq", "premium", {
      name: "Guest",
      preferredDevices: ["web"],
    });
    await deleteMemberProfile("u-2", secondary.id);
    const after = await listMemberProfiles("u-2", "Tariq", "premium");
    expect(after.profiles).toHaveLength(1);
  });
});

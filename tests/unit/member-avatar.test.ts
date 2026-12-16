import { describe, expect, it } from "vitest";

import {
  MEMBER_AVATAR_INK,
  MEMBER_AVATAR_VARIANTS,
  memberAvatarBackground,
  memberAvatarInitials,
  memberAvatarSeed,
  pickMemberAvatar,
} from "@/src/modules/identity/ui/member-avatar";

describe("memberAvatarSeed", () => {
  it("is deterministic and stays an unsigned 32-bit integer", () => {
    expect(memberAvatarSeed("u-1")).toBe(memberAvatarSeed("u-1"));
    expect(memberAvatarSeed("u-1")).toBeGreaterThanOrEqual(0);
    expect(memberAvatarSeed("u-1")).toBeLessThan(2 ** 32);
  });

  it("separates different members", () => {
    expect(memberAvatarSeed("u-1")).not.toBe(memberAvatarSeed("u-2"));
  });
});

describe("pickMemberAvatar", () => {
  it("always returns a member of the curated set", () => {
    expect(MEMBER_AVATAR_VARIANTS).toContain(pickMemberAvatar("Ahsan Habib"));
  });

  it("is stable for one member and spreads across the set", () => {
    expect(pickMemberAvatar("Ahsan Habib")).toEqual(pickMemberAvatar("Ahsan Habib"));

    const hues = new Set(
      Array.from({ length: 64 }, (_, index) => pickMemberAvatar(`member-${index}`).from),
    );
    expect(hues.size).toBeGreaterThan(1);
  });
});

describe("memberAvatarInitials", () => {
  it("takes one uppercase letter from each of the first two words", () => {
    expect(memberAvatarInitials("Ahsan Habib")).toBe("AH");
    expect(memberAvatarInitials("  ada   lovelace  byron ")).toBe("AL");
  });

  it("falls back to a single letter, then to a placeholder", () => {
    expect(memberAvatarInitials("Prince")).toBe("P");
    expect(memberAvatarInitials("   ")).toBe("?");
  });
});

describe("memberAvatarBackground", () => {
  it("paints the variant's gradient and keeps the white-ink contrast contract", () => {
    const first = MEMBER_AVATAR_VARIANTS[0];

    expect(memberAvatarBackground(first)).toBe(`linear-gradient(135deg, ${first.from}, ${first.to})`);
    expect(MEMBER_AVATAR_INK).toBe("#ffffff");
  });
});

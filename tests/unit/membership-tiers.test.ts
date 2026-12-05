import {
  MEMBERSHIP_TIERS,
  canPlayOnDevice,
  resolveTierPolicy,
} from "@/src/modules/membership/domain/membership-tiers";

describe("membership tier policy", () => {
  it("exposes three tiers ranked mobile < standard < premium", () => {
    expect(Object.keys(MEMBERSHIP_TIERS)).toEqual(["mobile", "standard", "premium"]);
    expect(MEMBERSHIP_TIERS.mobile.rank).toBe(0);
    expect(MEMBERSHIP_TIERS.standard.rank).toBe(1);
    expect(MEMBERSHIP_TIERS.premium.rank).toBe(2);
  });

  it("encodes the limit ladders", () => {
    expect(MEMBERSHIP_TIERS.mobile).toMatchObject({
      maxConcurrentStreams: 1,
      maxSignedInDevices: 1,
      maxDownloads: 1,
      maxVideoHeight: 720,
    });
    expect(MEMBERSHIP_TIERS.standard).toMatchObject({
      maxConcurrentStreams: 2,
      maxSignedInDevices: 3,
      maxDownloads: 2,
      maxVideoHeight: 1080,
    });
    expect(MEMBERSHIP_TIERS.premium).toMatchObject({
      maxConcurrentStreams: 4,
      maxSignedInDevices: 6,
      maxDownloads: 6,
      maxVideoHeight: 2160,
    });
    expect(MEMBERSHIP_TIERS.premium.allowedDeviceTypes).toEqual([
      "phone",
      "tablet",
      "computer",
      "tv",
      "other",
    ]);
  });

  it("resolves a policy and falls back to standard for an unknown tier", () => {
    expect(resolveTierPolicy("premium").tier).toBe("premium");
    expect(resolveTierPolicy(undefined).tier).toBe("standard");
    expect(resolveTierPolicy(null).tier).toBe("standard");
    expect(resolveTierPolicy("legacy").tier).toBe("standard");
  });

  it("blocks disallowed device types but always allows an unclassified `other` (D4)", () => {
    expect(canPlayOnDevice("mobile", "phone")).toBe(true);
    expect(canPlayOnDevice("mobile", "tablet")).toBe(true);
    expect(canPlayOnDevice("mobile", "computer")).toBe(false);
    expect(canPlayOnDevice("mobile", "tv")).toBe(false);
    expect(canPlayOnDevice("standard", "tv")).toBe(true);
    expect(canPlayOnDevice("premium", "computer")).toBe(true);

    // Fail-open: an unclassified device is always allowed, whatever the tier.
    expect(canPlayOnDevice("mobile", "other")).toBe(true);
    expect(canPlayOnDevice("standard", "other")).toBe(true);
    expect(canPlayOnDevice("premium", "other")).toBe(true);
  });
});

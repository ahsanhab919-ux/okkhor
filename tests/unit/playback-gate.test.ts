import { evaluatePlaybackGate } from "@/src/modules/experience/application/playback-gate";

const MEMBERS_ONLY = { accessLevel: "members_only" } as const;
const FREE = { accessLevel: "free" } as const;

describe("evaluatePlaybackGate", () => {
  it("allows a free title on any device, with no concurrency check", () => {
    expect(
      evaluatePlaybackGate({
        episode: FREE,
        tier: "mobile",
        hasActiveAccess: false,
        deviceType: "tv",
        activeStreamCount: 99,
      }),
    ).toEqual({ allowed: true, tier: "mobile" });
  });

  it("denies a non-member with an upgrade target", () => {
    expect(
      evaluatePlaybackGate({
        episode: MEMBERS_ONLY,
        tier: undefined,
        hasActiveAccess: false,
        deviceType: "phone",
        activeStreamCount: 0,
      }),
    ).toEqual({ allowed: false, denied: "not_member", upgradeTo: "mobile" });
  });

  it("denies a Mobile member playing on a computer or TV, pointing at Standard", () => {
    expect(
      evaluatePlaybackGate({
        episode: MEMBERS_ONLY,
        tier: "mobile",
        hasActiveAccess: true,
        deviceType: "computer",
        activeStreamCount: 0,
      }),
    ).toEqual({ allowed: false, denied: "device_type", upgradeTo: "standard" });
  });

  it("fail-opens for an unclassified device (D4)", () => {
    expect(
      evaluatePlaybackGate({
        episode: MEMBERS_ONLY,
        tier: "mobile",
        hasActiveAccess: true,
        deviceType: "other",
        activeStreamCount: 0,
      }),
    ).toEqual({ allowed: true, tier: "mobile" });
  });

  it("denies at the concurrency limit, pointing at the next tier", () => {
    expect(
      evaluatePlaybackGate({
        episode: MEMBERS_ONLY,
        tier: "standard",
        hasActiveAccess: true,
        deviceType: "phone",
        activeStreamCount: 2,
      }),
    ).toEqual({ allowed: false, denied: "concurrency", upgradeTo: "premium" });
  });

  it("allows a Premium member under the stream cap", () => {
    expect(
      evaluatePlaybackGate({
        episode: MEMBERS_ONLY,
        tier: "premium",
        hasActiveAccess: true,
        deviceType: "tv",
        activeStreamCount: 3,
      }),
    ).toEqual({ allowed: true, tier: "premium" });
  });
});

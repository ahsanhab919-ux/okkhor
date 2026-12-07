import { resolvePlaybackAccess } from "@/src/modules/episodes/application/playback-access";

describe("resolvePlaybackAccess", () => {
  it("allows a free episode for everyone", () => {
    expect(resolvePlaybackAccess({ accessLevel: "free" }, { hasActiveAccess: false })).toEqual({
      allowed: true,
      accessLevel: "free",
      reason: "free",
    });
  });

  it("allows a members-only episode for a viewer with active access", () => {
    expect(
      resolvePlaybackAccess({ accessLevel: "members_only" }, { hasActiveAccess: true }),
    ).toEqual({
      allowed: true,
      accessLevel: "members_only",
      reason: "active_membership",
    });
  });

  it("locks a members-only episode for a viewer without access", () => {
    expect(
      resolvePlaybackAccess({ accessLevel: "members_only" }, { hasActiveAccess: false }),
    ).toEqual({
      allowed: false,
      accessLevel: "members_only",
      reason: "membership_required",
    });
  });

  it("keeps a free episode open even for an active member", () => {
    expect(resolvePlaybackAccess({ accessLevel: "free" }, { hasActiveAccess: true }).allowed).toBe(
      true,
    );
  });

  it("denies a member whose plan cannot play on this device", () => {
    expect(
      resolvePlaybackAccess(
        { accessLevel: "members_only" },
        { hasActiveAccess: true, deviceAllowed: false },
      ),
    ).toEqual({ allowed: false, accessLevel: "members_only", reason: "device_not_allowed" });
  });

  it("allows a member whose plan permits this device (and free titles on any device)", () => {
    expect(
      resolvePlaybackAccess(
        { accessLevel: "members_only" },
        { hasActiveAccess: true, deviceAllowed: true },
      ),
    ).toEqual({ allowed: true, accessLevel: "members_only", reason: "active_membership" });

    expect(
      resolvePlaybackAccess({ accessLevel: "free" }, { hasActiveAccess: true, deviceAllowed: false }),
    ).toEqual({ allowed: true, accessLevel: "free", reason: "free" });
  });
});

import type { AccessLevel, Episode } from "../domain/episode-types";

/** Why a playback decision came out the way it did — surfaced to the UI so it can explain a lock. */
export type PlaybackAccessReason =
  | "free"
  | "active_membership"
  | "membership_required"
  | "device_not_allowed";

export type PlaybackAccessDecision = {
  allowed: boolean;
  accessLevel: AccessLevel;
  reason: PlaybackAccessReason;
};

/**
 * The viewer facts a playback decision needs. `hasActiveAccess` is the membership fact; the optional
 * `deviceAllowed` is a composition-root verdict (does the member's plan permit *this* device type?).
 * It is absent when unknown, so the decider never guesses (D4 — an unclassified device fails open,
 * and the caller passes `true` for it).
 */
export type ViewerAccess = {
  hasActiveAccess: boolean;
  deviceAllowed?: boolean;
};

/**
 * The single access decision for one episode and one viewer (`ADR-002`): `free` plays for anyone;
 * `members_only` requires an active membership and a plan that permits the device. Pure and
 * synchronous, so the HTTP route, the server page, and the HLS broker can all call it without
 * touching storage.
 */
export function resolvePlaybackAccess(
  episode: Pick<Episode, "accessLevel">,
  viewer: ViewerAccess,
): PlaybackAccessDecision {
  if (episode.accessLevel === "free") {
    return { allowed: true, accessLevel: "free", reason: "free" };
  }

  if (!viewer.hasActiveAccess) {
    return { allowed: false, accessLevel: "members_only", reason: "membership_required" };
  }

  if (viewer.deviceAllowed === false) {
    return { allowed: false, accessLevel: "members_only", reason: "device_not_allowed" };
  }

  return { allowed: true, accessLevel: "members_only", reason: "active_membership" };
}

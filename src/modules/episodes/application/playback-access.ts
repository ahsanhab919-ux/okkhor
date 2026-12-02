import type { AccessLevel, Episode } from "../domain/episode-types";

/** Why a playback decision came out the way it did — surfaced to the UI so it can explain a lock. */
export type PlaybackAccessReason = "free" | "active_membership" | "membership_required";

export type PlaybackAccessDecision = {
  allowed: boolean;
  accessLevel: AccessLevel;
  reason: PlaybackAccessReason;
};

/** The viewer's access facts, resolved by the composition root. Anonymous visitors pass `false`. */
export type ViewerAccess = {
  hasActiveAccess: boolean;
};

/**
 * The single access decision for one episode and one viewer (`ADR-002`): `free` plays for anyone;
 * `members_only` requires an active membership. Pure and synchronous, so the HTTP route, the server
 * page, and the HLS broker can all call it without touching storage.
 */
export function resolvePlaybackAccess(
  episode: Pick<Episode, "accessLevel">,
  viewer: ViewerAccess,
): PlaybackAccessDecision {
  if (episode.accessLevel === "free") {
    return { allowed: true, accessLevel: "free", reason: "free" };
  }

  if (viewer.hasActiveAccess) {
    return { allowed: true, accessLevel: "members_only", reason: "active_membership" };
  }

  return { allowed: false, accessLevel: "members_only", reason: "membership_required" };
}

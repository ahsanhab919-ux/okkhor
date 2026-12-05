import type { Episode } from "@/src/modules/episodes/domain/episode-types";
import {
  resolvePlaybackAccess,
  type PlaybackAccessDecision,
} from "@/src/modules/episodes/application/playback-access";
import { getEpisodeRepository } from "@/src/modules/episodes/infrastructure/episode-repository";
import type { DeviceType } from "@/src/modules/identity/domain/device-classification";
import { getAuthRepository } from "@/src/modules/identity/infrastructure/auth-repository";
import { hasActiveAccess } from "@/src/modules/membership/application/access-service";
import { getMembershipState } from "@/src/modules/membership/application/membership-service";
import {
  canPlayOnDevice,
  resolveTierPolicy,
  type MembershipTier,
} from "@/src/modules/membership/domain/membership-tiers";
import {
  countActiveStreams,
  listActiveStreams,
} from "@/src/modules/playback-streams/application/playback-stream-service";
import type { PlaybackStreamRecord } from "@/src/modules/playback-streams/domain/playback-stream-types";

/** The four ways playback can be refused (§4.3). `device_limit` is produced at sign-in, not here. */
export type PlaybackDenialReason = "not_member" | "device_type" | "concurrency" | "device_limit";

export type PlaybackAuthorization =
  | { allowed: true; tier?: MembershipTier }
  | {
      allowed: false;
      denied: PlaybackDenialReason;
      upgradeTo?: MembershipTier;
      activeStreams?: PlaybackStreamRecord[];
    };

/** The next tier up, the target of a "Change plan" CTA. `undefined` at the ceiling. */
function upgradeTarget(tier?: MembershipTier): MembershipTier | undefined {
  if (tier === undefined) return "mobile";
  if (tier === "mobile") return "standard";
  if (tier === "standard") return "premium";
  return undefined;
}

/**
 * The pure decision table (§4.5). A free title is always allowed and never counts toward
 * concurrency; otherwise membership → device type → concurrency, in that order.
 */
export function evaluatePlaybackGate(input: {
  episode: Pick<Episode, "accessLevel">;
  tier?: MembershipTier;
  hasActiveAccess: boolean;
  deviceType: DeviceType;
  activeStreamCount: number;
}): PlaybackAuthorization {
  const deviceAllowed = canPlayOnDevice(input.tier, input.deviceType);
  const decision: PlaybackAccessDecision = resolvePlaybackAccess(input.episode, {
    hasActiveAccess: input.hasActiveAccess,
    deviceAllowed: input.hasActiveAccess ? deviceAllowed : undefined,
  });

  if (!decision.allowed) {
    return {
      allowed: false,
      denied: decision.reason === "device_not_allowed" ? "device_type" : "not_member",
      upgradeTo: upgradeTarget(input.tier),
    };
  }

  if (decision.reason === "free") {
    return { allowed: true, tier: input.tier };
  }

  if (input.activeStreamCount >= resolveTierPolicy(input.tier).maxConcurrentStreams) {
    return { allowed: false, denied: "concurrency", upgradeTo: upgradeTarget(input.tier) };
  }

  return { allowed: true, tier: input.tier };
}

/** The device type stored at sign-in; an unknown device is `other` (fail-open, D4). */
async function resolveStoredDeviceType(deviceId?: string): Promise<DeviceType> {
  if (!deviceId) {
    return "other";
  }

  const device = await getAuthRepository().getDeviceById(deviceId);

  return device?.deviceType ?? "other";
}

/**
 * Orchestrates the gate for `GET /archive/[id]` and `POST /api/playback/stream` (§4.3): it gathers
 * each fact through a module's public surface, then delegates to `evaluatePlaybackGate`.
 */
export async function authorizePlayback(input: {
  userId: string;
  episodeId: string;
  deviceId?: string;
}): Promise<PlaybackAuthorization> {
  const episode = await getEpisodeRepository().getPublishedEpisodeById(input.episodeId);

  if (!episode) {
    return { allowed: false, denied: "not_member" };
  }

  const state = await getMembershipState(input.userId);
  const tier = state.status === "active" ? state.tier : undefined;
  const actor = { id: input.userId, roles: [] };
  const result = evaluatePlaybackGate({
    episode,
    tier,
    hasActiveAccess: await hasActiveAccess(input.userId),
    deviceType: await resolveStoredDeviceType(input.deviceId),
    activeStreamCount: await countActiveStreams(actor),
  });

  if (!result.allowed && result.denied === "concurrency") {
    return { ...result, activeStreams: await listActiveStreams(actor) };
  }

  return result;
}

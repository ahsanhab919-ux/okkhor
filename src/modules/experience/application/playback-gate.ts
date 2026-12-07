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
  admitStream,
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
 * Gathers the per-request facts the pure gate needs, each through a module's public surface
 * (§4.5-1). Shared by the archive-page authorization and the atomic stream admission so the two
 * paths never drift.
 */
async function gatherPlaybackFacts(input: {
  userId: string;
  episodeId: string;
  deviceId?: string;
}): Promise<{
  episode: Episode | undefined;
  tier?: MembershipTier;
  hasActiveAccess: boolean;
  deviceType: DeviceType;
}> {
  const episode = await getEpisodeRepository().getPublishedEpisodeById(input.episodeId);
  const state = await getMembershipState(input.userId);
  const tier = state.status === "active" ? state.tier : undefined;

  return {
    episode,
    tier,
    hasActiveAccess: await hasActiveAccess(input.userId),
    deviceType: await resolveStoredDeviceType(input.deviceId),
  };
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
  const facts = await gatherPlaybackFacts(input);

  if (!facts.episode) {
    return { allowed: false, denied: "not_member" };
  }

  const actor = { id: input.userId, roles: [] };
  const result = evaluatePlaybackGate({
    episode: facts.episode,
    tier: facts.tier,
    hasActiveAccess: facts.hasActiveAccess,
    deviceType: facts.deviceType,
    activeStreamCount: await countActiveStreams(actor),
  });

  if (!result.allowed && result.denied === "concurrency") {
    return { ...result, activeStreams: await listActiveStreams(actor) };
  }

  return result;
}

/** The outcome of admitting a stream: the opened `streamId`, or the gate's refusal (§4.5-2). */
export type PlaybackStreamAdmission =
  | { admitted: true; streamId: string }
  | {
      admitted: false;
      denied: PlaybackDenialReason;
      upgradeTo?: MembershipTier;
      activeStreams?: PlaybackStreamRecord[];
    };

/**
 * Admits a playback stream for `POST /api/playback/stream` (§4.5-2). Membership and device-type are
 * gated first; the concurrency decision is then made **atomically** by `admitStream` — the count and
 * the insert are one serialized step, so two simultaneous starts can never both pass the advisory
 * count and exceed the tier cap. A refusal returns the denial with the member's active streams so
 * the player can render the "watching on too many devices" dialog.
 */
export async function admitPlaybackStream(input: {
  userId: string;
  episodeId: string;
  deviceId?: string;
}): Promise<PlaybackStreamAdmission> {
  const facts = await gatherPlaybackFacts(input);

  if (!facts.episode) {
    return { admitted: false, denied: "not_member" };
  }

  const gate = evaluatePlaybackGate({
    episode: facts.episode,
    tier: facts.tier,
    hasActiveAccess: facts.hasActiveAccess,
    deviceType: facts.deviceType,
    // Concurrency is decided by the atomic admission below, not from this pre-count.
    activeStreamCount: 0,
  });

  if (!gate.allowed) {
    return { admitted: false, denied: gate.denied, upgradeTo: gate.upgradeTo };
  }

  const actor = { id: input.userId, roles: [] };
  const stream = await admitStream(
    actor,
    { episodeId: input.episodeId, deviceId: input.deviceId },
    resolveTierPolicy(facts.tier).maxConcurrentStreams,
  );

  if (!stream) {
    return {
      admitted: false,
      denied: "concurrency",
      upgradeTo: upgradeTarget(facts.tier),
      activeStreams: await listActiveStreams(actor),
    };
  }

  return { admitted: true, streamId: stream.id };
}

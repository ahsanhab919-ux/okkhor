import { resolveTierPolicy } from "../domain/membership-tiers";
import { getMembershipRepository } from "../infrastructure/membership-repository";
import { getMembershipState } from "./membership-service";

/**
 * Whether the member currently holds access. Active means: a membership record exists, it is not
 * revoked, and its end is still in the future. The start is not re-checked because the activation
 * use case anchors an extension at the previous end, so `now < endsAt` is complete on its own.
 */
export async function hasActiveAccess(userId: string): Promise<boolean> {
  const record = await getMembershipRepository().getMembership(userId);

  if (!record || record.revokedAt) {
    return false;
  }

  return new Date(record.accessEndsAt).getTime() > Date.now();
}

/**
 * The signed-in device cap for a member's current tier, or `undefined` when there is no active
 * membership (no tier → no device-count gate; a signed-out or lapsed member is never blocked).
 * Injected into the identity sign-in path by the composition root, so `identity` imports nothing.
 */
export async function resolveDeviceLimitForUser(userId: string): Promise<number | undefined> {
  const state = await getMembershipState(userId);

  if (state.status !== "active") {
    return undefined;
  }

  return resolveTierPolicy(state.tier).maxSignedInDevices;
}

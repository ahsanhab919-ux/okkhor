import { getMembershipRepository } from "../infrastructure/membership-repository";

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

import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";

/**
 * Reading the community as staff — the moderation queue and a thread with its hidden replies — is
 * `community-manager` (spec §6.1: "Community spaces and threads"). Membership posting stays
 * role-free; this only widens *visibility*, never removes anything.
 */
export function canManageCommunity(claims: AccessClaims): boolean {
  return hasScope(claims, "community-manager");
}

/**
 * Hiding, restoring or locking a post, and triaging the report queue, is the `moderation` power.
 * §6.1 gives `community-manager` "no takedown authority", so the two are deliberately different
 * grants: an admin who may read the community is not thereby an admin who may remove from it — the
 * same distinction Task 13 drew between `content-review` and `moderation` (spec §5.4 row 3).
 */
export function canModerateCommunity(claims: AccessClaims): boolean {
  return hasScope(claims, "moderation");
}

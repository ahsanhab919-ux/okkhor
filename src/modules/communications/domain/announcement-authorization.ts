import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";

/**
 * Only a holder of `communications` may manage announcements: list them, compose them, or publish
 * them (spec §6.1, `broadcast-center-slice.md` §7).
 */
export function canManageCommunications(claims: AccessClaims): boolean {
  return hasScope(claims, "communications");
}

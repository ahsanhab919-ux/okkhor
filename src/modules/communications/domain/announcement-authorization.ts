import type { UserRole } from "@/src/modules/identity/domain/auth-types";

const COMMUNICATIONS_ROLES: readonly UserRole[] = ["admin"];

/**
 * Only administrators may manage announcements: list them, compose them, or publish them
 * (`broadcast-center-slice.md` §7). It is a narrower power than membership, mirroring
 * `canManageVideo`/`canModerate`.
 */
export function canManageCommunications(roles: readonly UserRole[]): boolean {
  return roles.some((role) => COMMUNICATIONS_ROLES.includes(role));
}

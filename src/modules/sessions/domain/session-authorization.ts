import type { UserRole } from "@/src/modules/identity/domain/auth-types";

const HOST_ROLES: readonly UserRole[] = ["scholar", "admin"];

/**
 * Only scholars and administrators may schedule a session. This mirrors content authoring's
 * `canAuthor` gate, keeping "who may run a session" a verified-member power
 * (`journal-club-sessions-slice.md` §5, §7).
 */
export function canHostSession(roles: readonly UserRole[]): boolean {
  return roles.some((role) => HOST_ROLES.includes(role));
}

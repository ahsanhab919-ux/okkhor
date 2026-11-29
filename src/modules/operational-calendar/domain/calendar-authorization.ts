import type { UserRole } from "@/src/modules/identity/domain/auth-types";

const CALENDAR_MANAGEMENT_ROLES: readonly UserRole[] = ["admin"];

/**
 * Only administrators may manage the operational calendar: list events, create them, read the
 * readiness view, or record preparation actions (`operational-calendar.md` §7). Managing the
 * calendar is a narrower power than membership, mirroring `canCurate`/`canModerate`.
 */
export function canManageCalendar(roles: readonly UserRole[]): boolean {
  return roles.some((role) => CALENDAR_MANAGEMENT_ROLES.includes(role));
}

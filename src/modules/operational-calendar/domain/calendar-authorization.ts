import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";

/**
 * Managing the operational calendar — listing events, creating them, recording preparation actions —
 * is the `task-manager` power: §6.1 lists "the operational calendar" under that scope. The
 * readiness *view* deliberately takes no scope at all; it is a read-only summary that two console
 * pages of different areas render.
 */
export function canManageCalendar(claims: AccessClaims): boolean {
  return hasScope(claims, "task-manager");
}

import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";

/**
 * Only a holder of `media-manager` may manage video productions. There is no `video` scope: Task
 * 12's `CONSOLE_NAV_SCOPES` maps the whole Video Studio area to `media-manager`, because a
 * production is media (spec §6.1).
 */
export function canManageVideo(claims: AccessClaims): boolean {
  return hasScope(claims, "media-manager");
}

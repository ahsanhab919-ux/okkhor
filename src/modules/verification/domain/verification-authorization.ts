import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";

/** Only a holder of `scholar-review` may list, read, or decide applications (spec §6.1). */
export function canReview(claims: AccessClaims): boolean {
  return hasScope(claims, "scholar-review");
}

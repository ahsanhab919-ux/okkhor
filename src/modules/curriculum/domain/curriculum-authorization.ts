import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";

/**
 * Only a holder of `curriculum-editor` may curate the syllabus: list units, create them, or advance
 * their status (spec §6.1, `curriculum-slice.md` §7).
 */
export function canCurate(claims: AccessClaims): boolean {
  return hasScope(claims, "curriculum-editor");
}

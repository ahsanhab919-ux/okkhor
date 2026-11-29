import type { UserRole } from "@/src/modules/identity/domain/auth-types";

const CURATION_ROLES: readonly UserRole[] = ["admin"];

/**
 * Only administrators may curate the syllabus: list units, create them, or advance their status
 * (`curriculum-slice.md` §7). Curation is a narrower power than membership, mirroring
 * `canModerate`/`canReview`.
 */
export function canCurate(roles: readonly UserRole[]): boolean {
  return roles.some((role) => CURATION_ROLES.includes(role));
}

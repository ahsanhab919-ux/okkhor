import type { UserRole } from "@/src/modules/identity/domain/auth-types";

const VIDEO_ROLES: readonly UserRole[] = ["admin"];

/**
 * Only administrators may manage video productions: list them, compose them, or advance them
 * (`video-studio-slice.md` §7). It is a narrower power than membership, mirroring
 * `canCurate`/`canModerate`.
 */
export function canManageVideo(roles: readonly UserRole[]): boolean {
  return roles.some((role) => VIDEO_ROLES.includes(role));
}

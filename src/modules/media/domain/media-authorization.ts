import type { UserRole } from "@/src/modules/identity/domain/auth-types";

const MEDIA_MANAGER_ROLES: readonly UserRole[] = ["admin"];

/**
 * Only `admin` may ingest media. Ingestion writes to shared object storage and publishes assets
 * for the whole platform, so it is an administrative capability, mirroring `canReviewContent`
 * and `canModerate`.
 */
export function canManageMedia(roles: readonly UserRole[]): boolean {
  return roles.some((role) => MEDIA_MANAGER_ROLES.includes(role));
}

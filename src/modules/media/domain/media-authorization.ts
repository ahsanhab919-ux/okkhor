import type { UserRole } from "@/src/modules/identity/domain/auth-types";

const MEDIA_MANAGER_ROLES: readonly UserRole[] = ["admin"];

/**
 * Roles that may open their *own* media batch: a scholar uploading a source asset from Creator
 * Studio, or an administrator. This is narrower than a manager — an author can only ever touch the
 * batches they own (enforced per-use-case against the batch's `ownerId`), never the shared register.
 */
const MEDIA_AUTHOR_ROLES: readonly UserRole[] = ["scholar", "admin"];

/**
 * Only `admin` may manage the shared ingestion register: listing every batch, publishing or
 * discarding one, and correcting any batch's mapping. Mirrors `canReviewContent` and `canModerate`.
 */
export function canManageMedia(roles: readonly UserRole[]): boolean {
  return roles.some((role) => MEDIA_MANAGER_ROLES.includes(role));
}

/**
 * A `scholar` or `admin` may create a batch and drive its own uploads. The use cases still scope the
 * subsequent reads and writes to the batch's `ownerId`, so a scholar reaches only their own media.
 */
export function canUploadMedia(roles: readonly UserRole[]): boolean {
  return roles.some((role) => MEDIA_AUTHOR_ROLES.includes(role));
}

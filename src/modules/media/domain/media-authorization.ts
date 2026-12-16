import { hasScope } from "@/src/modules/identity/domain/staff-authorization";
import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";

/**
 * Managing media ingestion — batches, asset metadata, upload troubleshooting — is the staff power
 * `media-manager` (spec §6.1). The owner holds every scope implicitly (`hasScope`).
 */
export function canManageMedia(claims: AccessClaims): boolean {
  return hasScope(claims, "media-manager");
}

/**
 * Uploading media is open to a member scholar (a creator uploads their own assets) and to a
 * `media-manager`. The audience check keeps a staff principal out of the creator path unless the
 * scope grants it (D5).
 */
export function canUploadMedia(claims: AccessClaims): boolean {
  return (claims.aud === "member" && claims.roles.includes("scholar")) || canManageMedia(claims);
}

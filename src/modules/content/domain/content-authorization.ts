import { hasScope } from "@/src/modules/identity/domain/staff-authorization";
import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";

/**
 * A scholar authors research items. The audience check is the substance of the D5 decision: a staff
 * principal — owner or admin — is *never* an author, which is what makes `removedBy === authorId` a
 * reliable way to tell a creator's trash from a staff takedown (spec §5.4).
 */
export function canAuthor(claims: AccessClaims): boolean {
  return claims.aud === "member" && claims.roles.includes("scholar");
}

/**
 * Reviewing a submitted item — claiming it, publishing it, or sending it back — is the staff power
 * `content-review` (spec §6.1). The owner holds every scope implicitly (`hasScope`).
 */
export function canReviewContent(claims: AccessClaims): boolean {
  return hasScope(claims, "content-review");
}

/**
 * Taking an item down — the terminal removal that labels it "Removed by Okkhor" — is the staff power
 * `moderation`, and it is deliberately **not** the same grant as `content-review` (spec §5.4 row 3,
 * §6.1). An admin who may publish is not thereby an admin who may remove.
 */
export function canModerateContent(claims: AccessClaims): boolean {
  return hasScope(claims, "moderation");
}

import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";

/**
 * Hosting a journal-club session is a member scholar's power, exactly as authoring is (D5): a staff
 * principal is never a host, which keeps "who may run a session" a verified-member power
 * (`journal-club-sessions-slice.md` §5, §7).
 */
export function canHostSession(claims: AccessClaims): boolean {
  return claims.aud === "member" && claims.roles.includes("scholar");
}

/**
 * Staff oversight of somebody else's session — editing or cancelling it — is the
 * `community-manager` power. Journal club is community programming, and pinning it here keeps
 * `moderation` exactly the takedown scope of §5.4 rather than letting it grow to cover every
 * member-owned resource.
 */
export function canManageSessions(claims: AccessClaims): boolean {
  return hasScope(claims, "community-manager");
}

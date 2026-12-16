import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";

/**
 * A payout request is a member scholar's own withdrawal, so it is open to scholars themselves and
 * to a holder of `finance` (who may open one on a member's behalf — spec §6.1). Staff are never
 * scholars (D5), which is why the two arms are spelled out rather than folded into one predicate.
 */
export function canRequestPayout(claims: AccessClaims): boolean {
  return (claims.aud === "member" && claims.roles.includes("scholar")) || hasScope(claims, "finance");
}

/**
 * Adjudicating the payout queue — approving, paying, or rejecting a request — is the `finance`
 * power, and it is deliberately a different grant from requesting one (spec §6.1).
 */
export function canManagePayouts(claims: AccessClaims): boolean {
  return hasScope(claims, "finance");
}

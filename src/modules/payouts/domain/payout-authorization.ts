import type { UserRole } from "@/src/modules/identity/domain/auth-types";

const PAYOUT_REQUESTER_ROLES: readonly UserRole[] = ["scholar", "admin"];

const PAYOUT_MANAGER_ROLES: readonly UserRole[] = ["admin"];

/**
 * A payout request is a scholar's own withdrawal, so it is open to scholars themselves and to
 * administrators (who may open one on a member's behalf). It mirrors the identity gates that decide
 * who may hold funds.
 */
export function canRequestPayout(roles: readonly UserRole[]): boolean {
  return roles.some((role) => PAYOUT_REQUESTER_ROLES.includes(role));
}

/**
 * Adjudicating the payout queue — approving, paying, or rejecting a request — is administrator-only.
 * It is a narrower power than requesting one, mirroring the payments module's `canManagePayments`.
 */
export function canManagePayouts(roles: readonly UserRole[]): boolean {
  return roles.some((role) => PAYOUT_MANAGER_ROLES.includes(role));
}

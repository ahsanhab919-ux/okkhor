import type { UserRole } from "@/src/modules/identity/domain/auth-types";

const PAYMENT_ROLES: readonly UserRole[] = ["admin"];

/**
 * Only administrators may manage the revenue ledger: list entries, record them, or settle them
 * (`payments-slice.md` §7). It is a narrower power than membership, mirroring `canCurate`/`canModerate`.
 */
export function canManagePayments(roles: readonly UserRole[]): boolean {
  return roles.some((role) => PAYMENT_ROLES.includes(role));
}

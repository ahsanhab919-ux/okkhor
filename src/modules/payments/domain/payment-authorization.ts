import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";

/**
 * Only a holder of `finance` may manage the revenue ledger: list entries, record them, or settle
 * them (spec §6.1, `payments-slice.md` §7). The owner holds every scope implicitly (`hasScope`).
 */
export function canManagePayments(claims: AccessClaims): boolean {
  return hasScope(claims, "finance");
}

import type { UserRole } from "@/src/modules/identity/domain/auth-types";

const AUDIT_READER_ROLES: readonly UserRole[] = ["admin"];

/**
 * Reading the content-audit ledger is administrator-only: it exposes who acted on which content and
 * why, so it is a staff powersurface. `super_admin` always co-occurs with `admin`, so a single
 * `"admin"` membership covers both. Mirrors the payouts module's `canManagePayouts`.
 */
export function canReadContentAudit(roles: readonly UserRole[]): boolean {
  return roles.some((role) => AUDIT_READER_ROLES.includes(role));
}

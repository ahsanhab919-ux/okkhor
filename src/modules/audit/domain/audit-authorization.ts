import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";

/**
 * Reading the content-audit ledger is the `audit-viewer` power — a read-only scope, because the
 * ledger exposes who acted on which content and why (spec §6.1).
 */
export function canReadContentAudit(claims: AccessClaims): boolean {
  return hasScope(claims, "audit-viewer");
}

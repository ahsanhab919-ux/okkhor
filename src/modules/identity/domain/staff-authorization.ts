import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";
import { STAFF_SCOPES, type StaffScope } from "@/src/modules/identity/domain/staff-scopes";

/**
 * The three predicates that replace the retired administrator-role check (spec §6.5, ADR-011 service layer).
 * They take the *claims* rather than a role list, because the account kind and the granted scopes are
 * what the token now carries. A member claim is never staff, whatever its roles say.
 */
export function isStaff(claims: Pick<AccessClaims, "aud">): boolean {
  return claims.aud === "staff";
}

/** The owner tier. The owner reaches the entire staff surface and is the only actor who may manage staff. */
export function isOwner(claims: Pick<AccessClaims, "aud"> & { staffTier?: string }): boolean {
  return claims.aud === "staff" && claims.staffTier === "owner";
}

/**
 * Does this principal hold this named power? The owner holds all thirteen implicitly and needs no
 * grant rows (spec §3.3); an admin holds exactly the scopes granted to it. A member holds none.
 */
export function hasScope(
  claims:
    | (Pick<AccessClaims, "aud"> & { staffTier?: string; scopes?: readonly string[] })
    | undefined,
  scope: StaffScope,
): boolean {
  if (!claims || claims.aud !== "staff") {
    return false;
  }

  if (claims.staffTier === "owner") {
    return true;
  }

  return (claims.scopes ?? []).includes(scope);
}

/** The owner's implicit scope set, used when minting an owner token. */
export function ownerScopeSet(): string[] {
  return [...STAFF_SCOPES];
}

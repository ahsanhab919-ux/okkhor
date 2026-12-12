import type { NextRequest } from "next/server";

import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";

/**
 * Composition-root helper: resolve the acting member from the access-token cookie through the
 * identity module's public surface. Throws an `AuthError` (401) when unauthenticated. The extra
 * contact fields are for the payment gateway only — the membership use cases treat the actor as an
 * opaque `{ id }`.
 */
export type MembershipActorContext = {
  id: string;
  displayName: string;
  email: string;
  phoneNumber?: string;
  /** The verified claims, so the context also satisfies the membership module's `MembershipActor`. */
  claims: AccessClaims;
};

export async function resolveMembershipActor(request: NextRequest): Promise<MembershipActorContext> {
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    throw new AuthError("Access token is required.", "AUTH_UNAUTHORIZED", 401);
  }

  const session = await getSessionFromAccessToken(accessToken);

  return {
    id: session.user.id,
    displayName: session.user.displayName,
    email: session.user.email,
    phoneNumber: session.user.phoneNumber,
    claims: session.claims,
  };
}

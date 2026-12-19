import type { NextRequest } from "next/server";

import { resolveStaffRequestSession } from "@/src/modules/identity/api/staff-session";
import type { PaymentActor } from "@/src/modules/payments/domain/payment-types";

/**
 * Composition-root helper: resolve the acting administrator across owner and access cookies through
 * the identity module's public surface. Throws an `AuthError` (401) when unauthenticated. The
 * `admin` ledger rule itself is enforced by the payments service (`payments-slice.md` §7).
 */
export async function resolvePaymentActor(request: NextRequest): Promise<PaymentActor> {
  const session = await resolveStaffRequestSession(request);

  return { id: session.user.id, roles: session.user.roles, claims: session.claims };
}

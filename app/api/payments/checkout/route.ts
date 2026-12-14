import type { NextRequest } from "next/server";

import { recordEvent } from "@/src/modules/analytics/application/analytics-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { resolveSafeNextPath } from "@/src/modules/identity/domain/auth-navigation";
import { membershipErrorResponse, membershipJson } from "@/src/modules/membership/api/membership-http";
import { startCheckout } from "@/src/modules/membership/application/membership-service";
import { SELECTABLE_PAYMENT_PROVIDERS } from "@/src/modules/membership/domain/membership-schemas";
import { getPaymentProvider } from "@/src/modules/membership/infrastructure/providers/payment-provider-selector";

import { resolveMembershipActor } from "../../membership/membership-actor";

export const runtime = "nodejs";

/**
 * The method the member chose on the plan page wins over the deployment default; anything else
 * (omitted, or not one of the selectable ids) falls back to `MEMBERSHIP_PAYMENT_PROVIDER`, so a
 * client that only sends `{ planCode }` keeps starting a checkout.
 */
function resolveProviderName(requested: unknown): string {
  if (
    typeof requested === "string" &&
    (SELECTABLE_PAYMENT_PROVIDERS as readonly string[]).includes(requested)
  ) {
    return requested;
  }

  return process.env.MEMBERSHIP_PAYMENT_PROVIDER || "bkash";
}

/** Starts a hosted checkout for the signed-in member and returns the gateway URL to redirect to. */
export async function POST(request: NextRequest) {
  try {
    const actor = await resolveMembershipActor(request);
    const body = await request.json();
    const providerName = resolveProviderName(body.provider);
    const origin = new URL(request.url).origin;
    // `US-3.3`: a buyer who began checkout from an episode is returned to it after a verified
    // payment, not the generic confirmation page. Only a safe, same-origin internal path is honoured
    // (an open-redirect guard), and the provider's success URL is the only channel that survives
    // the gateway round-trip.
    const returnPath = resolveSafeNextPath(body.next, "");
    const successUrl = returnPath
      ? `${origin}${returnPath}${returnPath.includes("?") ? "&" : "?"}status=success`
      : `${origin}/account/welcome?status=success`;

    const session = await startCheckout(actor, body, {
      // Resolved lazily: `startCheckout` validates the plan and records the pending payment before
      // the gateway is contacted, so an unknown plan reports 404 even when the provider is not
      // configured yet.
      get provider() {
        return getPaymentProvider(providerName);
      },
      urls: {
        successUrl,
        // A decline or a change of mind returns to the plan grid, which acknowledges the outcome
        // instead of silently re-rendering as if nothing happened.
        failUrl: `${origin}/account/plan?status=failed`,
        cancelUrl: `${origin}/account/plan?status=cancelled`,
        ipnUrl: `${origin}/api/payments/webhooks/${providerName}`,
      },
      customer: { name: actor.displayName, email: actor.email, phone: actor.phoneNumber ?? "" },
    });

    // `checkout_start` is server-authoritative: the browser may close before the gateway redirect,
    // and a server-emitted event always uses a stable per-member session id.
    await recordEvent(
      { name: "checkout_start", sessionId: `server:${actor.id}`, properties: { planCode: body.planCode } },
      actor.id,
    );

    return membershipJson({ checkout: session }, { status: 201 });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return membershipErrorResponse(error, request);
  }
}

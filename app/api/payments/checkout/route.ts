import type { NextRequest } from "next/server";

import { recordEvent } from "@/src/modules/analytics/application/analytics-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { membershipErrorResponse, membershipJson } from "@/src/modules/membership/api/membership-http";
import { startCheckout } from "@/src/modules/membership/application/membership-service";
import { getPaymentProvider } from "@/src/modules/membership/infrastructure/providers/payment-provider-selector";

import { resolveMembershipActor } from "../../membership/membership-actor";

export const runtime = "nodejs";

function resolveProviderName(): string {
  return process.env.MEMBERSHIP_PAYMENT_PROVIDER || "bkash";
}

/** Starts a hosted checkout for the signed-in member and returns the gateway URL to redirect to. */
export async function POST(request: NextRequest) {
  try {
    const actor = await resolveMembershipActor(request);
    const body = await request.json();
    const providerName = resolveProviderName();
    const origin = new URL(request.url).origin;
    const billingUrl = `${origin}/settings/billing`;

    const session = await startCheckout(actor, body, {
      // Resolved lazily: `startCheckout` validates the plan and records the pending payment before
      // the gateway is contacted, so an unknown plan reports 404 even when the provider is not
      // configured yet.
      get provider() {
        return getPaymentProvider(providerName);
      },
      urls: {
        successUrl: `${billingUrl}?status=success`,
        failUrl: `${billingUrl}?status=failed`,
        cancelUrl: `${billingUrl}?status=cancelled`,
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

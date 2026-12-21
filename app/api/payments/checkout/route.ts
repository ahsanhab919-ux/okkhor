import type { NextRequest } from "next/server";

import { recordEvent } from "@/src/modules/analytics/application/analytics-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { resolveSafeNextPath } from "@/src/modules/identity/domain/auth-navigation";
import { membershipErrorResponse, membershipJson } from "@/src/modules/membership/api/membership-http";
import { startCheckout } from "@/src/modules/membership/application/membership-service";
import { SELECTABLE_PAYMENT_PROVIDERS } from "@/src/modules/membership/domain/membership-schemas";
import { getPaymentProvider } from "@/src/modules/membership/infrastructure/providers/payment-provider-selector";
import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale } from "@/src/modules/platform/domain/locale";
import { localizePath } from "@/src/modules/platform/domain/locale-path";
import { enforceApiRateLimitResponse } from "@/src/modules/platform/application/api-rate-limit";
import { resolveRequestOrigin } from "@/src/shared/http/request-origin";

import { resolveMembershipActor } from "../../membership/membership-actor";

export const runtime = "nodejs";

const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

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
    const limited = await enforceApiRateLimitResponse("paymentCheckout", actor.id);
    if (limited) return limited;
    const body = await request.json();
    const providerName = resolveProviderName(body.provider);
    const locale = isLocale(body.locale) ? body.locale : DEFAULT_LOCALE;
    const origin = resolveRequestOrigin(request);
    // `US-3.3`: a buyer who began checkout from an episode is returned to it after a verified
    // payment, not the generic confirmation page. Only a safe, same-origin internal path is honoured
    // (an open-redirect guard), and the provider's success URL is the only channel that survives
    // the gateway round-trip. `next` is a return-path *hint*, never a payment input, and a JSON body
    // can carry any type under it â€” so a non-string value is dropped here rather than handed to the
    // path guard (which trims its argument) or to the checkout schema (which would reject the whole
    // payment over a junk hint).
    const requestedNext = typeof body.next === "string" ? body.next : undefined;
    const returnPath = resolveSafeNextPath(requestedNext, "");
    const input = { ...body, next: requestedNext };
    // The success leg is built lazily: `startCheckout` mints the payment id, so only then can the
    // confirmation page be told *which* checkout it is receiving â€” otherwise it would have to guess
    // from the member's latest payment. The episode return (US-3.3) keeps its own path.
    const successUrl = ({ paymentId }: { paymentId: string }) => {
      if (!returnPath) {
        return `${origin}${localizePath(locale, "/account/welcome")}?status=success&payment=${paymentId}`;
      }

      // Merge `status=success` through `URL` rather than concatenating it: a `#fragment` in the
      // return path would otherwise swallow everything appended after it, so the confirmation page
      // would never see the outcome.
      const url = new URL(returnPath, origin);
      url.searchParams.set("status", "success");

      return url.toString();
    };

    const session = await startCheckout(actor, input, {
      // Resolved lazily: `startCheckout` validates the plan and records the pending payment before
      // the gateway is contacted, so an unknown plan reports 404 even when the provider is not
      // configured yet.
      get provider() {
        return getPaymentProvider(providerName);
      },
      urls: {
        successUrl,
        // A decline or a change of mind returns to the plan grid, which acknowledges the outcome
        // instead of silently re-rendering as if nothing happened. The locale-prefixed path keeps
        // the member in the language they paid in.
        failUrl: `${origin}${localizePath(locale, "/account/plan")}?status=failed`,
        cancelUrl: `${origin}${localizePath(locale, "/account/plan")}?status=cancelled`,
        // bKash returns the browser here rather than to `successUrl`, so this leg has no locale of
        // its own â€” the `okkhor_locale` cookie set below is what the callback redirect reads.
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

    const response = membershipJson({ checkout: session }, { status: 201 });
    // Carry the buyer's language across the gateway round-trip: the browser-callback leg (bKash)
    // can only see `ipnUrl`, and the edge would default its un-prefixed paths to `en`. `SameSite=Lax`
    // is sent on the top-level navigation back from the gateway, mirroring `setLocaleAction`.
    response.cookies.set(LOCALE_COOKIE, locale, {
      path: "/",
      maxAge: LOCALE_COOKIE_MAX_AGE,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    });

    return response;
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return membershipErrorResponse(error, request);
  }
}

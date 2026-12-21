import type { NextRequest } from "next/server";

import { notifyMembershipActivated } from "@/app/api/membership/notify-producers";
import { recordEvent } from "@/src/modules/analytics/application/analytics-service";
import { membershipErrorResponse, membershipJson } from "@/src/modules/membership/api/membership-http";
import { activateFromProviderEvent } from "@/src/modules/membership/application/membership-service";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import { getPaymentProvider } from "@/src/modules/membership/infrastructure/providers/payment-provider-selector";
import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale } from "@/src/modules/platform/domain/locale";
import { localizePath } from "@/src/modules/platform/domain/locale-path";
import { resolveRequestOrigin } from "@/src/shared/http/request-origin";

export const runtime = "nodejs";

/** Verifies a provider event and applies it; shared by the server webhook and the browser redirect. */
async function processProviderEvent(providerName: string, rawBody: string, headers: Record<string, string>) {
  const provider = getPaymentProvider(providerName);
  const event = await provider.parseWebhook({ rawBody, headers });
  const outcome = await activateFromProviderEvent(providerName, event);

  // `checkout_success` is emitted only on a fresh activation, so a provider retry cannot inflate it.
  if (outcome.status === "activated") {
    const payment = await getMembershipRepository().getPaymentByReference(
      providerName,
      event.providerReference,
    );

    if (payment) {
      await recordEvent(
        { name: "checkout_success", sessionId: `server:${payment.userId}`, properties: { planCode: payment.planCode } },
        payment.userId,
      );

      const membership = await getMembershipRepository().getMembership(payment.userId);

      await notifyMembershipActivated(payment.userId, {
        planCode: payment.planCode,
        planLabel: payment.planCode ?? "archive",
        accessEndsAt: membership?.accessEndsAt,
      });
    }
  }

  return { event, outcome };
}

/**
 * The provider callback (SSLCommerz IPN / Stripe webhook). The raw body is read untouched so the
 * provider adapter can verify its signature over the exact bytes. An unknown reference with no
 * event id answers 200 with `outcome: "ignored"` so that provider stops retrying. A Stripe event
 * whose payment row is not recorded yet answers 503, and the event id is not consumed, so Stripe
 * retries once the row exists.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ provider: string }> }) {
  try {
    const { provider: providerName } = await context.params;
    const rawBody = await request.text();
    const headers: Record<string, string> = {};
    request.headers.forEach((value, key) => {
      headers[key.toLowerCase()] = value;
    });

    const { outcome } = await processProviderEvent(providerName, rawBody, headers);

    return membershipJson({ outcome: outcome.status });
  } catch (error) {
    return membershipErrorResponse(error, request);
  }
}

// Providers that return the customer with a browser redirect instead of a server-to-server webhook.
const REDIRECT_CALLBACK_PROVIDERS = new Set(["bkash"]);

/**
 * The browser-redirect callback (bKash `callbackURL?paymentID=…&status=…`). The query string is
 * only a hint: the adapter confirms the payment with the provider before anything is applied. A
 * confirmed payment lands on the Thank-You confirmation; a decline or a change of mind lands on the
 * plan grid, which acknowledges the outcome.
 */
export async function GET(request: NextRequest, context: { params: Promise<{ provider: string }> }) {
  const { provider: providerName } = await context.params;
  const url = new URL(request.url);

  if (!REDIRECT_CALLBACK_PROVIDERS.has(providerName)) {
    return membershipJson({ error: "Method not allowed" }, { status: 405 });
  }

  let status: "success" | "failed" | "cancelled" = "failed";
  let paymentId: string | undefined;
  try {
    const { event } = await processProviderEvent(providerName, url.searchParams.toString(), {});
    status = event.status === "confirmed" ? "success" : event.status === "cancelled" ? "cancelled" : "failed";

    if (status === "success") {
      // Carry the confirmed payment's id into the confirmation page so its receipt is *this*
      // checkout's, not whatever payment happens to be newest on the account.
      paymentId = (
        await getMembershipRepository().getPaymentByReference(providerName, event.providerReference)
      )?.id;
    }
  } catch {
    status = "failed";
  }

  // The gateway returns the browser here without a locale of its own, so the member's language rides
  // in on the `okkhor_locale` cookie the checkout route set — `SameSite=Lax` survives this
  // top-level navigation back from the provider. A confirmed payment lands on the Thank-You
  // confirmation; a decline or a change of mind lands on the plan grid, which acknowledges the
  // outcome.
  const cookieLocale = request.cookies.get(LOCALE_COOKIE)?.value;
  const locale = isLocale(cookieLocale) ? cookieLocale : DEFAULT_LOCALE;

  // Build the return leg from the public origin the proxies forwarded, never the connection's own
  // `Host` (the internal container address behind Caddy), or the browser is sent to a host it cannot
  // resolve and the post-payment screen is unreachable even on a successful payment.
  const target = new URL(
    localizePath(locale, status === "success" ? "/account/welcome" : "/account/plan"),
    resolveRequestOrigin(request),
  );
  target.searchParams.set("status", status);

  if (paymentId) {
    target.searchParams.set("payment", paymentId);
  }

  return Response.redirect(target.toString(), 303);
}

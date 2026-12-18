import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { t } from "@/src/modules/experience/i18n";
import {
  buildAccountWelcomeLabels,
  buildAccountWelcomeView,
} from "@/src/modules/experience/localize";
import {
  AccountWelcomeScreen,
} from "@/src/modules/experience/ui/consumer/account/account-welcome-screen";
import { ONBOARDING_PATH } from "@/src/modules/experience/ui/consumer/onboarding/onboarding-steps";
import {
  getLatestConfirmedPayment,
  getMemberPaymentById,
  getMembershipState,
} from "@/src/modules/membership/application/membership-service";
import type { MembershipPayment } from "@/src/modules/membership/domain/membership-types";
import { localizePath } from "@/src/modules/platform/domain/locale-path";

import { getLocaleFromParams } from "../../../../i18n";
import { getSettingsViewer } from "../../../../settings-session";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await getLocaleFromParams(params);

  return { title: `${t(locale, "account.page.welcome.title")} · Okkhor` };
}

/**
 * The post-payment confirmation (`/account/welcome`): the Thank-You hero and the transaction
 * receipt. The state is read from the member's own payments rather than the query alone, so a reload
 * settles a slow webhook; a `?status=failed` return is honoured as a decline even when an older
 * confirmed payment exists.
 *
 * A `?payment=` return names the checkout that just finished (both the Stripe success leg and the
 * bKash browser callback carry it), so only *that* payment's truth is shown: a still-pending one
 * settles to the confirming state instead of borrowing an older member's receipt, and once the
 * webhook lands the same URL shows the new receipt. Without the reference — a plain visit, or a
 * provider that returns no id — the member's latest confirmed payment is the receipt as before.
 */
export default async function AccountWelcomePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ status?: string; payment?: string }>;
}) {
  const { status, payment: paymentId } = await searchParams;
  const locale = await getLocaleFromParams(params);
  const viewer = await getSettingsViewer();

  if (!viewer) {
    // Carry the *whole* welcome URL into `next` — not just the path — so signing in returns the
    // buyer to this checkout's own outcome. Dropping `status`/`payment` would land them on a bare
    // welcome page, which falls back to the newest confirmed payment and could show an older receipt
    // for a checkout that is actually still pending (or one that failed). The path stays
    // locale-prefixed so the edge does not default it back to `en`.
    const carried = new URLSearchParams();

    if (status) {
      carried.set("status", status);
    }

    if (paymentId) {
      carried.set("payment", paymentId);
    }

    const query = carried.toString();
    const next = `${localizePath(locale, "/account/welcome")}${query ? `?${query}` : ""}`;

    redirect(`/auth?next=${encodeURIComponent(next)}`);
  }

  // A decline never shows a receipt, so the read is skipped. Otherwise the correlated checkout's own
  // payment decides the state; a payment that is not yet confirmed (or not the member's) yields the
  // null receipt the "confirming" state renders.
  let payment: MembershipPayment | undefined;

  if (status !== "failed") {
    const correlated = paymentId ? await getMemberPaymentById(viewer.user.id, paymentId) : undefined;

    payment = correlated
      ? correlated.status === "confirmed"
        ? correlated
        : undefined
      : await getLatestConfirmedPayment(viewer.user.id);
  }

  const state = await getMembershipState(viewer.user.id);

  return (
    <AccountWelcomeScreen
      view={buildAccountWelcomeView(locale, payment, {
        status,
        renewalDate: state.renewalAt ?? null,
      })}
      labels={buildAccountWelcomeLabels(locale)}
      // The post-checkout CTA now starts the first-run sequence instead of dropping the new member
      // on the catalogue. `/onboarding` carries its own steps; the member leaves it at `/home`.
      startHref={localizePath(locale, ONBOARDING_PATH)}
    />
  );
}

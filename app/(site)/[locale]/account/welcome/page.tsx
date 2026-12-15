import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { t } from "@/src/modules/experience/i18n";
import {
  buildAccountWelcomeLabels,
  buildAccountWelcomeView,
} from "@/src/modules/experience/localize";
import { AccountWelcomeScreen } from "@/src/modules/experience/ui/consumer";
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
    // Carry the *locale-prefixed* welcome path into `next`, so signing in returns the buyer to the
    // same language they paid in — the edge would otherwise default the un-prefixed path to `en`.
    redirect(`/auth?next=${encodeURIComponent(localizePath(locale, "/account/welcome"))}`);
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
    />
  );
}

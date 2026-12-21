import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { t } from "@/src/modules/experience/i18n";
import {
  buildAccountMembershipLabels,
  buildAccountMembershipView,
} from "@/src/modules/experience/localize";
import {
  AccountMembershipScreen,
} from "@/src/modules/experience/ui/consumer/account/account-membership-screen";
import {
  getLatestConfirmedPayment,
  getMembershipState,
  listMemberPayments,
  MEMBERSHIP_HISTORY_PAGE_SIZE,
  paymentCursorOf,
} from "@/src/modules/membership/application/membership-service";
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

  return { title: `${t(locale, "account.page.membership.title")} · Okkhor` };
}

/**
 * The Hub Membership tab (`/account/membership`) — Netflix's Membership screen, adapted: plan
 * details, payment info with "Cancel Membership" / "Resume membership", and the member's own
 * payment history (with "Load more"). Gift-code actions remain out of scope
 * (`subscription-payment-flow.md`). Every read is scoped to the signed-in member's `user_id`, so the
 * page can never surface another member's data.
 */
export default async function AccountMembershipPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const locale = await getLocaleFromParams(params);
  const viewer = await getSettingsViewer();

  if (!viewer) {
    // Carry the *locale-prefixed* membership path into `next`, so signing in returns the member to
    // the same language they left — the edge would otherwise default the un-prefixed path to `en`.
    redirect(`/auth?next=${encodeURIComponent(localizePath(locale, "/account/membership"))}`);
  }

  // Read the three facts the screen needs in one round: the access state, the receipt behind the
  // payment-method line, and the first page of the member's own payment history. A full first page
  // means there may be more, so the island's "Load more" resumes from the last row's cursor.
  const [state, latestPayment, history] = await Promise.all([
    getMembershipState(viewer.user.id),
    getLatestConfirmedPayment(viewer.user.id),
    listMemberPayments(viewer.user.id, { limit: MEMBERSHIP_HISTORY_PAGE_SIZE }),
  ]);

  const historyCursor =
    history.length === MEMBERSHIP_HISTORY_PAGE_SIZE
      ? paymentCursorOf(history[history.length - 1])
      : null;

  return (
    <AccountMembershipScreen
      title={t(locale, "account.page.membership.title")}
      lead={t(locale, "account.page.membership.lead")}
      view={buildAccountMembershipView(locale, state, latestPayment, history)}
      labels={buildAccountMembershipLabels(locale)}
      locale={locale}
      historyCursor={historyCursor}
    />
  );
}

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
  getMembershipState,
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

  return { title: `${t(locale, "account.page.welcome.title")} · Okkhor` };
}

/**
 * The post-payment confirmation (`/account/welcome`): the Thank-You hero and the transaction
 * receipt. The state is read from the member's own most recent confirmed payment rather than the
 * query alone, so a reload settles a slow webhook; a `?status=failed` return is honoured as a
 * decline even when an older confirmed payment exists.
 */
export default async function AccountWelcomePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  const locale = await getLocaleFromParams(params);
  const viewer = await getSettingsViewer();

  if (!viewer) {
    // Carry the *locale-prefixed* welcome path into `next`, so signing in returns the buyer to the
    // same language they paid in — the edge would otherwise default the un-prefixed path to `en`.
    redirect(`/auth?next=${encodeURIComponent(localizePath(locale, "/account/welcome"))}`);
  }

  // A decline never shows a receipt, so the read is skipped; a success (or a plain visit) shows the
  // member's own confirmed payment or, absent one, the "confirming" state.
  const payment = status === "failed" ? undefined : await getLatestConfirmedPayment(viewer.user.id);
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

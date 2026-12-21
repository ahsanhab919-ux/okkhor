import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { t } from "@/src/modules/experience/i18n";
import {
  buildAccountOverviewLabels,
  buildAccountOverviewView,
} from "@/src/modules/experience/localize";
import {
  AccountOverviewScreen,
} from "@/src/modules/experience/ui/consumer/account/account-overview-screen";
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

  return { title: `${t(locale, "account.page.overview.title")} · Okkhor` };
}

/**
 * The Hub Overview tab (`/account/overview`) — Netflix's account landing, adapted: the member's
 * membership details and a Quick Links list. Both reads are scoped to the signed-in member's
 * `user_id`, so the page can never surface another member's data.
 */
export default async function AccountOverviewPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const locale = await getLocaleFromParams(params);
  const viewer = await getSettingsViewer();

  if (!viewer) {
    // Carry the *locale-prefixed* path into `next` so signing in returns the member to the same
    // language they left (the edge would otherwise default the un-prefixed path to `en`).
    redirect(`/auth?next=${encodeURIComponent(localizePath(locale, "/account/overview"))}`);
  }

  const [state, latestPayment] = await Promise.all([
    getMembershipState(viewer.user.id),
    getLatestConfirmedPayment(viewer.user.id),
  ]);

  return (
    <AccountOverviewScreen
      title={t(locale, "account.page.overview.title")}
      lead={t(locale, "account.page.overview.lead")}
      view={buildAccountOverviewView(locale, state, latestPayment)}
      labels={buildAccountOverviewLabels(locale)}
    />
  );
}

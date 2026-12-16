import type { ReactNode } from "react";

import { AccountCancelBanner, AccountNav } from "@/src/modules/experience/ui/consumer";
import {
  buildAccountCancelBannerLabels,
  buildAccountNavLabels,
} from "@/src/modules/experience/localize";
import { getMembershipState } from "@/src/modules/membership/application/membership-service";

import { getLocaleFromParams } from "../../../i18n";
import { getSettingsViewer } from "../../../settings-session";
import { ConsumerShellServer } from "../../../consumer-shell-server";

/**
 * The Account & Identity Hub shell: every `/account/*` page renders inside the consumer shell with
 * the shared `AccountNav` and, while a cancellation is pending, the hub-wide cancellation banner.
 * Copy is resolved server-side so the catalog never crosses the boundary.
 */
export default async function AccountLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const locale = await getLocaleFromParams(params);
  const viewer = await getSettingsViewer();

  // Surface a pending cancellation on every Hub page. The island hides itself on the Membership tab,
  // which already carries the inline control, so this never doubles a Resume button.
  let cancelBanner: ReactNode = null;

  if (viewer) {
    const state = await getMembershipState(viewer.user.id);

    if (state.cancelAtPeriodEnd && state.status === "active" && state.accessEndsAt) {
      cancelBanner = (
        <AccountCancelBanner
          locale={locale}
          expiresOn={state.accessEndsAt.slice(0, 10)}
          labels={buildAccountCancelBannerLabels(locale)}
        />
      );
    }
  }

  return (
    <ConsumerShellServer locale={locale} palette="product">
      <AccountNav labels={buildAccountNavLabels(locale)} />
      {cancelBanner}
      {children}
    </ConsumerShellServer>
  );
}

import { redirect } from "next/navigation";
import React from "react";

import { t } from "@/src/modules/experience/i18n";
import { getMembershipState, reconcilePendingPaymentsForUser } from "@/src/modules/membership/application/membership-service";
import { MEMBERSHIP_PLANS } from "@/src/modules/membership/domain/membership-plans";
import { BillingScreen } from "@/src/modules/membership/ui/billing-screen";
import { getPreferences } from "@/src/modules/settings/application/settings-service";
import { SettingsNav } from "@/src/modules/settings/ui/settings-nav";

import { getLocale } from "../../i18n";
import { getSettingsViewer } from "../../settings-session";

export const dynamic = "force-dynamic";

/**
 * The `/settings/billing` page: the member's membership state and the term plans, mirroring the
 * settings pages' shell. The access state is resolved server-side and passed to the island as
 * serializable props; the checkout itself is started from the island against the payments API.
 */
export default async function BillingSettingsPage() {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=/settings/billing");
  }

  const locale = await getLocale();
  // Only re-check pending payments when the member opted in; the default is off because Bangladesh
  // members reconcile with bKash manually. The check swallows gateway errors.
  const preferences = await getPreferences(viewer.actor);
  if (preferences.autoReconcilePayments) {
    await reconcilePendingPaymentsForUser(viewer.user.id);
  }
  const state = await getMembershipState(viewer.user.id);

  return (
    <section className="content-band settings-page">
      <div className="section-heading">
        <div>
          <p className="eyebrow eyebrow--blue">{t(locale, "settings.nav.account")}</p>
          <h2>Membership</h2>
        </div>
        <p>Manage your Okkhor membership and choose a plan.</p>
      </div>

      <SettingsNav
        active="account"
        labels={{
          ariaLabel: t(locale, "settings.nav.ariaLabel"),
          account: t(locale, "settings.nav.account"),
          security: t(locale, "settings.nav.security"),
        }}
      />
      <BillingScreen initialState={state} plans={MEMBERSHIP_PLANS} />
    </section>
  );
}

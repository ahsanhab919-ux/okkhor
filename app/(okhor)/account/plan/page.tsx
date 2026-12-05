import { redirect } from "next/navigation";

import { t } from "@/src/modules/experience/i18n";
import { getMembershipState } from "@/src/modules/membership/application/membership-service";
import { MEMBERSHIP_PLANS } from "@/src/modules/membership/domain/membership-plans";
import { BillingScreen } from "@/src/modules/membership/ui/billing-screen";

import { getLocale } from "../../../i18n";
import { getSettingsViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

export const metadata = { title: "Plan & billing · Okkhor" };

/** The Hub Plan & billing tab: the member's membership state and the term plans. */
export default async function AccountPlanPage() {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Faccount%2Fplan");
  }

  const locale = await getLocale();
  const state = await getMembershipState(viewer.user.id);

  return (
    <section className="max-w-3xl">
      <header className="mb-6">
        <h1 className="font-headline text-2xl font-bold text-on-surface">
          {t(locale, "account.page.plan.title")}
        </h1>
        <p className="text-sm text-on-surface-variant mt-1">
          {t(locale, "account.page.plan.lead")}
        </p>
      </header>

      <BillingScreen initialState={state} plans={MEMBERSHIP_PLANS} />
    </section>
  );
}

import { redirect } from "next/navigation";

import {
  buildAccountWelcomeLabels,
  buildAccountWelcomeView,
} from "@/src/modules/experience/localize";
import { AccountWelcomeScreen } from "@/src/modules/experience/ui/consumer";
import {
  getLatestConfirmedPayment,
  getMembershipState,
} from "@/src/modules/membership/application/membership-service";

import { getLocaleFromParams } from "../../../../i18n";
import { getSettingsViewer } from "../../../../settings-session";

export const dynamic = "force-dynamic";

export const metadata = { title: "Welcome · Okkhor" };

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
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Faccount%2Fwelcome");
  }

  const locale = await getLocaleFromParams(params);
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

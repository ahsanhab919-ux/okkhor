import { redirect } from "next/navigation";

import { t } from "@/src/modules/experience/i18n";
import { buildAccountPlanLabels, buildTierCards } from "@/src/modules/experience/localize";
import { AccountPlanScreen } from "@/src/modules/experience/ui/consumer";
import { listDevices } from "@/src/modules/identity/application/device-service";
import { getMembershipState } from "@/src/modules/membership/application/membership-service";
import { resolveTierPolicy } from "@/src/modules/membership/domain/membership-tiers";
import { countActiveStreams } from "@/src/modules/playback-streams/application/playback-stream-service";

import { getLocaleFromParams } from "../../../../i18n";
import { getSettingsViewer } from "../../../../settings-session";

export const dynamic = "force-dynamic";

export const metadata = { title: "Plan & billing · Okkhor" };

/** The Hub Plan & billing tab: current tier, live usage, and the tier comparison (§4.6). */
export default async function AccountPlanPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Faccount%2Fplan");
  }

  const locale = await getLocaleFromParams(params);
  const state = await getMembershipState(viewer.user.id);
  const tier = state.status === "active" ? state.tier : undefined;
  const policy = resolveTierPolicy(tier);
  const streams = await countActiveStreams({ id: viewer.user.id, roles: [] });

  // The device count is read through the identity service, so the page needs no repository access.
  const devices = await listDevices(viewer.user.id);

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

      <AccountPlanScreen
        tier={tier ?? null}
        renewalDate={state.renewalAt ? state.renewalAt.slice(0, 10) : null}
        usage={{
          devices: devices.length,
          streams,
          deviceLimit: policy.maxSignedInDevices,
          streamLimit: policy.maxConcurrentStreams,
        }}
        tiers={buildTierCards(locale, tier)}
        labels={buildAccountPlanLabels(locale)}
      />
    </section>
  );
}

import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { t } from "@/src/modules/experience/i18n";
import { buildAccountPlanLabels, buildTierCards } from "@/src/modules/experience/localize";
import {
  AccountPlanScreen,
} from "@/src/modules/experience/ui/consumer/account/account-plan-screen";
import { listDevices } from "@/src/modules/identity/application/device-service";
import { resolveSafeNextPath } from "@/src/modules/identity/domain/auth-navigation";
import { getMembershipState } from "@/src/modules/membership/application/membership-service";
import { resolvePlanByCode } from "@/src/modules/membership/domain/membership-plans";
import { resolveTierPolicy } from "@/src/modules/membership/domain/membership-tiers";
import { listOfferedPaymentProviders } from "@/src/modules/membership/infrastructure/providers/payment-provider-selector";
import { localizePath } from "@/src/modules/platform/domain/locale-path";
import { countActiveStreams } from "@/src/modules/playback-streams/application/playback-stream-service";

import { getLocaleFromParams } from "../../../../i18n";
import { getSettingsViewer } from "../../../../settings-session";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await getLocaleFromParams(params);

  return { title: `${t(locale, "account.page.plan.title")} · Okkhor` };
}

/** The Hub Plan & billing tab: current tier, live usage, and the tier comparison (§4.6). */
export default async function AccountPlanPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ next?: string; status?: string; plan?: string; step?: string }>;
}) {
  const { next, status, plan, step } = await searchParams;
  // `US-3.3`: carry the buyer's intended destination (e.g. the episode they were watching) into
  // checkout, so a verified payment returns them there. Only a safe internal path is forwarded; the
  // API re-validates it before it reaches a gateway redirect.
  const returnPath = resolveSafeNextPath(next, "");
  const initialPlanCode = typeof plan === "string" ? resolvePlanByCode(plan)?.code : undefined;
  // A failed or cancelled gateway return lands here with `?status=`; anything else is ignored so a
  // hand-typed query cannot fake an alert.
  const returnStatus = status === "failed" || status === "cancelled" ? status : undefined;
  // The sign-up funnel marks its hand-off with `?step=payment`, which selects the focused Step 3
  // checkout instead of the hub. A hand-typed marker is harmless: without a `plan` there is no step.
  const checkoutStep = step === "payment";
  const locale = await getLocaleFromParams(params);
  const viewer = await getSettingsViewer();

  if (!viewer) {
    const query = new URLSearchParams();
    if (initialPlanCode) query.set("plan", initialPlanCode);
    if (returnPath) query.set("next", returnPath);
    if (checkoutStep) query.set("step", "payment");
    const path = localizePath(locale, "/account/plan");
    redirect(`/auth?next=${encodeURIComponent(query.size ? `${path}?${query}` : path)}`);
  }

  const state = await getMembershipState(viewer.user.id);
  const tier = state.status === "active" ? state.tier : undefined;
  const policy = resolveTierPolicy(tier);
  const streams = await countActiveStreams({ id: viewer.user.id, roles: [] });

  // The device count is read through the identity service, so the page needs no repository access.
  const devices = await listDevices(viewer.user.id);

  return (
    <AccountPlanScreen
      title={t(locale, "account.page.plan.title")}
      lead={t(locale, "account.page.plan.lead")}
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
      providers={listOfferedPaymentProviders()}
      initialPlanCode={initialPlanCode}
      next={returnPath || undefined}
      locale={locale}
      status={returnStatus}
      checkoutStep={checkoutStep}
    />
  );
}

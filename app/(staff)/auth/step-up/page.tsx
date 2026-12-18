import type { Metadata } from "next";
import React from "react";

import { resolveSafeNextPath } from "@/src/modules/identity/domain/auth-navigation";
import { AuthCanvas } from "@/src/modules/identity/ui/auth-canvas";
import { StepUpPanel, type StepUpPanelLabels } from "@/src/modules/identity/ui/step-up-panel";
import { t } from "@/src/modules/experience/i18n";

import { getLocale } from "../../../i18n-cookie";

export const metadata: Metadata = {
  title: "Confirm Sign-In | Okkhor",
};

/**
 * The new-device step-up screen (`2d` §6.5/§6.8). It resolves no privileged data — the account is
 * bound by the `okkhor_stepup` cookie, not the URL — and only reads `next` (where to continue) plus
 * the masked `to`/`also` the credential island forwarded. `/auth/step-up` is not in the middleware
 * matcher, so it renders before any session exists.
 */
export default async function LoginStepUpPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; to?: string; also?: string }>;
}) {
  const locale = await getLocale();
  const params = await searchParams;

  const stepUpLabels: StepUpPanelLabels = {
    subtitle: t(locale, "identity.stepUp.subtitle"),
    sentToEmail: t(locale, "identity.stepUp.sentToEmail"),
    sentToEmailAndPhone: t(locale, "identity.stepUp.sentToEmailAndPhone"),
    fieldCode: t(locale, "identity.stepUp.fieldCode"),
    submit: t(locale, "identity.stepUp.submit"),
    submitting: t(locale, "identity.stepUp.submitting"),
    resend: t(locale, "identity.stepUp.resend"),
    resendIn: t(locale, "identity.stepUp.resendIn"),
    resent: t(locale, "identity.stepUp.resent"),
    invalid: t(locale, "identity.stepUp.invalid"),
    requestFailed: t(locale, "identity.stepUp.requestFailed"),
    signOut: t(locale, "identity.stepUp.signOut"),
  };

  return (
    <AuthCanvas>
      <section className="space-y-6">
        <div>
          <h1 className="font-headline font-extrabold text-2xl sm:text-3xl text-on-surface">
            {t(locale, "identity.stepUp.title")}
          </h1>
        </div>

        <StepUpPanel
          labels={stepUpLabels}
          nextPath={resolveSafeNextPath(params.next, "/archive")}
          sentTo={params.to}
          sentToPhone={params.also === "phone"}
        />
      </section>
    </AuthCanvas>
  );
}

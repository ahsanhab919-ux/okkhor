import type { Metadata } from "next";
import Link from "next/link";
import React from "react";

import { resolveSafeNextPath } from "@/src/modules/identity/domain/auth-navigation";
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
    <div className="okhor-shell min-h-screen bg-surface text-on-surface flex flex-col justify-between editorial-grid">
      <header className="h-16 px-6 lg:px-12 flex items-center justify-between border-b border-outline-variant/20 bg-surface/80 backdrop-blur-md">
        <Link
          href="/"
          className="text-2xl font-extrabold font-headline tracking-tight text-on-surface"
        >
          Okkhor
        </Link>
        <div className="flex items-center gap-4">
          <Link
            href="/"
            className="text-xs font-semibold text-on-surface-variant hover:text-on-surface transition-colors"
          >
            {t(locale, "identity.auth.landingLink")}
          </Link>
          <span className="px-3 py-1.5 rounded-lg bg-surface-container-high border border-outline-variant/30 text-xs font-bold flex items-center gap-1.5">
            <span className="material-symbols-outlined text-base text-primary">language</span>
            {t(locale, "identity.auth.language")}
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <section className="w-full max-w-md p-8 sm:p-10 space-y-6">
          <div>
            <h1 className="font-headline font-extrabold text-2xl sm:text-3xl text-on-surface">
              {t(locale, "identity.stepUp.title")}
            </h1>
          </div>

          <StepUpPanel
            labels={stepUpLabels}
            nextPath={resolveSafeNextPath(params.next)}
            sentTo={params.to}
            sentToPhone={params.also === "phone"}
          />
        </section>
      </main>

      <footer className="py-5 px-6 text-center text-[11px] text-outline">
        {t(locale, "identity.auth.federatedNote")}
      </footer>
    </div>
  );
}

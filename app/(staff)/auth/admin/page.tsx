import type { Metadata } from "next";
import Link from "next/link";
import React from "react";

import { resolveSafeNextPath } from "@/src/modules/identity/domain/auth-navigation";
import { AdminSigninPanel, type AdminSigninPanelLabels } from "@/src/modules/identity/ui/admin-signin-panel";
import { t } from "@/src/modules/experience/i18n";

import { getLocale } from "../../../i18n-cookie";

export const metadata: Metadata = {
  title: "Administrator Sign-In | Okkhor",
};

/**
 * The dedicated administrator sign-in screen (WP-C, C2/C3). Like `/auth/step-up` it resolves no
 * privileged data — the account is bound by the `okkhor_admin_totp` cookie, not the URL — and only
 * reads `next` (where to continue). `/auth/admin` is not in the middleware matcher, so it renders
 * before any session exists. It mirrors the `(okhor)` shell of the member sign-in screen.
 */
export default async function AdminSigninPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const locale = await getLocale();
  const params = await searchParams;

  const labels: AdminSigninPanelLabels = {
    heading: t(locale, "identity.adminAuth.heading"),
    lead: t(locale, "identity.adminAuth.lead"),
    fieldEmail: t(locale, "identity.adminAuth.fieldEmail"),
    fieldPassword: t(locale, "identity.adminAuth.fieldPassword"),
    signIn: t(locale, "identity.adminAuth.signIn"),
    signingIn: t(locale, "identity.adminAuth.signingIn"),
    totpTitle: t(locale, "identity.adminAuth.totpTitle"),
    totpLead: t(locale, "identity.adminAuth.totpLead"),
    fieldCode: t(locale, "identity.adminAuth.fieldCode"),
    verify: t(locale, "identity.adminAuth.verify"),
    verifying: t(locale, "identity.adminAuth.verifying"),
    useRecovery: t(locale, "identity.adminAuth.useRecovery"),
    useAuthenticator: t(locale, "identity.adminAuth.useAuthenticator"),
    recoveryTitle: t(locale, "identity.adminAuth.recoveryTitle"),
    recoveryLead: t(locale, "identity.adminAuth.recoveryLead"),
    recoveryField: t(locale, "identity.adminAuth.recoveryField"),
    redeem: t(locale, "identity.adminAuth.redeem"),
    redeeming: t(locale, "identity.adminAuth.redeeming"),
    enrolTitle: t(locale, "identity.adminAuth.enrolTitle"),
    enrolLead: t(locale, "identity.adminAuth.enrolLead"),
    secretLabel: t(locale, "identity.adminAuth.secretLabel"),
    uriLabel: t(locale, "identity.adminAuth.uriLabel"),
    copy: t(locale, "identity.adminAuth.copy"),
    copied: t(locale, "identity.adminAuth.copied"),
    enrolConfirm: t(locale, "identity.adminAuth.enrolConfirm"),
    enrolling: t(locale, "identity.adminAuth.enrolling"),
    recoveryCodesTitle: t(locale, "identity.adminAuth.recoveryCodesTitle"),
    recoveryCodesLead: t(locale, "identity.adminAuth.recoveryCodesLead"),
    recoveryCodesNote: t(locale, "identity.adminAuth.recoveryCodesNote"),
    continue: t(locale, "identity.adminAuth.continue"),
    notAdmin: t(locale, "identity.adminAuth.notAdmin"),
    backToMember: t(locale, "identity.adminAuth.backToMember"),
    invalid: t(locale, "identity.adminAuth.invalid"),
    requestFailed: t(locale, "identity.adminAuth.requestFailed"),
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
        <section className="w-full max-w-md p-8 sm:p-10">
          <AdminSigninPanel labels={labels} nextPath={resolveSafeNextPath(params.next)} />
        </section>
      </main>

      <footer className="py-5 px-6 text-center text-[11px] text-outline">
        {t(locale, "identity.auth.federatedNote")}
      </footer>
    </div>
  );
}

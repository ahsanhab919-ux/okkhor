import type { Metadata } from "next";
import Link from "next/link";
import React from "react";

import { resolveSafeNextPath } from "@/src/modules/identity/domain/auth-navigation";
import {
  OwnerSigninPanel,
  type OwnerSigninPanelLabels,
} from "@/src/modules/identity/ui/owner-signin-panel";
import { t } from "@/src/modules/experience/i18n";

import { getLocale } from "../../../i18n-cookie";

export const metadata: Metadata = {
  title: "Owner Sign-In | Okkhor",
};

/**
 * The dedicated owner sign-in screen (spec §4.4). Like `/auth/admin` it resolves no privileged data —
 * the account is bound by the `okkhor_owner_totp` cookie, not the URL — and only reads `next`. It is
 * not in the middleware matcher, so it renders before any session exists.
 */
export default async function OwnerSigninPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const locale = await getLocale();
  const params = await searchParams;

  const labels: OwnerSigninPanelLabels = {
    heading: t(locale, "identity.ownerAuth.heading"),
    lead: t(locale, "identity.ownerAuth.lead"),
    fieldEmail: t(locale, "identity.ownerAuth.fieldEmail"),
    fieldPassword: t(locale, "identity.ownerAuth.fieldPassword"),
    signIn: t(locale, "identity.ownerAuth.signIn"),
    signingIn: t(locale, "identity.ownerAuth.signingIn"),
    totpTitle: t(locale, "identity.ownerAuth.totpTitle"),
    totpLead: t(locale, "identity.ownerAuth.totpLead"),
    fieldCode: t(locale, "identity.ownerAuth.fieldCode"),
    verify: t(locale, "identity.ownerAuth.verify"),
    verifying: t(locale, "identity.ownerAuth.verifying"),
    useRecovery: t(locale, "identity.ownerAuth.useRecovery"),
    useAuthenticator: t(locale, "identity.ownerAuth.useAuthenticator"),
    recoveryTitle: t(locale, "identity.ownerAuth.recoveryTitle"),
    recoveryLead: t(locale, "identity.ownerAuth.recoveryLead"),
    recoveryField: t(locale, "identity.ownerAuth.recoveryField"),
    redeem: t(locale, "identity.ownerAuth.redeem"),
    redeeming: t(locale, "identity.ownerAuth.redeeming"),
    enrolTitle: t(locale, "identity.ownerAuth.enrolTitle"),
    enrolLead: t(locale, "identity.ownerAuth.enrolLead"),
    secretLabel: t(locale, "identity.ownerAuth.secretLabel"),
    uriLabel: t(locale, "identity.ownerAuth.uriLabel"),
    copy: t(locale, "identity.ownerAuth.copy"),
    copied: t(locale, "identity.ownerAuth.copied"),
    enrolConfirm: t(locale, "identity.ownerAuth.enrolConfirm"),
    enrolling: t(locale, "identity.ownerAuth.enrolling"),
    recoveryCodesTitle: t(locale, "identity.ownerAuth.recoveryCodesTitle"),
    recoveryCodesLead: t(locale, "identity.ownerAuth.recoveryCodesLead"),
    recoveryCodesNote: t(locale, "identity.ownerAuth.recoveryCodesNote"),
    continue: t(locale, "identity.ownerAuth.continue"),
    backToMember: t(locale, "identity.ownerAuth.backToMember"),
    invalid: t(locale, "identity.ownerAuth.invalid"),
    requestFailed: t(locale, "identity.ownerAuth.requestFailed"),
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
          <OwnerSigninPanel labels={labels} nextPath={resolveSafeNextPath(params.next)} />
        </section>
      </main>

      <footer className="py-5 px-6 text-center text-[11px] text-outline">
        {t(locale, "identity.auth.federatedNote")}
      </footer>
    </div>
  );
}

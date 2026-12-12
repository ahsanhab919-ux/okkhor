import type { Metadata } from "next";
import Link from "next/link";
import React, { Suspense } from "react";

import { t } from "@/src/modules/experience/i18n";
import { AuthPageShell } from "@/src/modules/identity/ui/auth-page-shell";
import type { CredentialAuthPanelLabels } from "@/src/modules/identity/ui/credential-auth-panel";

import { getLocale } from "../../i18n-cookie";

export async function generateMetadata(): Promise<Metadata> {
  // The sign-in surface sits outside `[locale]`, so its document title comes from the
  // `okkhor_locale` cookie the edge writes when a locale-prefixed gated path redirects here
  // (`frontend-audit` Q3).
  const locale = await getLocale();

  return { title: t(locale, "identity.auth.metaTitle") };
}

/**
 * The sign-in surface, ported from `okhor-new`'s `SignInScreen` (top bar / split auth card /
 * editorial grid / federated footer) while keeping the app's real authentication: the credential
 * login/register/reset island in the form column. It lives inside the `(okhor)` route group so it
 * renders with the `okhor-new` design foundation (`theme.css`), exactly like the other ported
 * screens (`ADR-010`).
 */
export default async function AuthPage() {
  const locale = await getLocale();

  const credentialLabels: CredentialAuthPanelLabels = {
    heading: t(locale, "identity.auth.signInTitle"),
    lead: t(locale, "identity.auth.signInLead"),
    forgotPassword: t(locale, "identity.auth.forgotPassword"),
    orContinueWith: t(locale, "identity.auth.orContinueWith"),
    federatedUnavailable: t(locale, "identity.auth.federatedUnavailable"),
    federatedSoon: t(locale, "identity.auth.federatedSoon"),
    newToArchive: t(locale, "identity.auth.newToArchive"),
    createAccount: t(locale, "identity.auth.createAccount"),
    requestFailed: t(locale, "identity.credential.requestFailed"),
    tabAria: t(locale, "identity.credential.tabAria"),
    tabLogin: t(locale, "identity.credential.tabLogin"),
    tabRegister: t(locale, "identity.credential.tabRegister"),
    tabReset: t(locale, "identity.credential.tabReset"),
    statusInitial: t(locale, "identity.credential.statusInitial"),
    sessionRestored: t(locale, "identity.credential.sessionRestored"),
    sessionFound: t(locale, "identity.credential.sessionFound"),
    loginSuccess: t(locale, "identity.credential.loginSuccess"),
    loginFailed: t(locale, "identity.credential.loginFailed"),
    registerSuccess: t(locale, "identity.credential.registerSuccess"),
    registerFailed: t(locale, "identity.credential.registerFailed"),
    sessionCleared: t(locale, "identity.credential.sessionCleared"),
    continue: t(locale, "identity.credential.continue"),
    logout: t(locale, "identity.credential.logout"),
    fieldEmail: t(locale, "identity.credential.fieldEmail"),
    fieldDisplayName: t(locale, "identity.credential.fieldDisplayName"),
    fieldPhoneOptional: t(locale, "identity.credential.fieldPhoneOptional"),
    fieldPassword: t(locale, "identity.credential.fieldPassword"),
    signingIn: t(locale, "identity.credential.signingIn"),
    loginContinue: t(locale, "identity.credential.loginContinue"),
    creatingAccount: t(locale, "identity.credential.creatingAccount"),
    registerContinue: t(locale, "identity.credential.registerContinue"),
    reset: {
      title: t(locale, "identity.credential.reset.title"),
      step1Lead: t(locale, "identity.credential.reset.step1Lead"),
      sendCode: t(locale, "identity.credential.reset.sendCode"),
      sending: t(locale, "identity.credential.reset.sending"),
      step2Title: t(locale, "identity.credential.reset.step2Title"),
      step2Lead: t(locale, "identity.credential.reset.step2Lead"),
      fieldCode: t(locale, "identity.credential.reset.fieldCode"),
      resend: t(locale, "identity.credential.reset.resend"),
      resendIn: t(locale, "identity.credential.reset.resendIn"),
      resent: t(locale, "identity.credential.reset.resent"),
      changeEmail: t(locale, "identity.credential.reset.changeEmail"),
      back: t(locale, "identity.credential.reset.back"),
      step3Title: t(locale, "identity.credential.reset.step3Title"),
      step3Lead: t(locale, "identity.credential.reset.step3Lead"),
      fieldNewPassword: t(locale, "identity.credential.reset.fieldNewPassword"),
      fieldConfirmPassword: t(locale, "identity.credential.reset.fieldConfirmPassword"),
      show: t(locale, "identity.credential.reset.show"),
      hide: t(locale, "identity.credential.reset.hide"),
      strengthWeak: t(locale, "identity.credential.reset.strengthWeak"),
      strengthFair: t(locale, "identity.credential.reset.strengthFair"),
      strengthStrong: t(locale, "identity.credential.reset.strengthStrong"),
      strengthHint: t(locale, "identity.credential.reset.strengthHint"),
      mismatch: t(locale, "identity.credential.reset.mismatch"),
      submit: t(locale, "identity.credential.reset.submit"),
      updating: t(locale, "identity.credential.reset.updating"),
      doneTitle: t(locale, "identity.credential.reset.doneTitle"),
      doneLead: t(locale, "identity.credential.reset.doneLead"),
      doneCta: t(locale, "identity.credential.reset.doneCta"),
      invalidEmail: t(locale, "identity.credential.reset.invalidEmail"),
      requestFailed: t(locale, "identity.credential.reset.requestFailed"),
      confirmFailed: t(locale, "identity.credential.reset.confirmFailed"),
    },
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
        <Suspense fallback={null}>
          <AuthPageShell credentialLabels={credentialLabels} />
        </Suspense>
      </main>

      <footer className="py-5 px-6 text-center text-[11px] text-outline">
        {t(locale, "identity.auth.federatedNote")}
      </footer>
    </div>
  );
}

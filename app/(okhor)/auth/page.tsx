import type { Metadata } from "next";
import Link from "next/link";
import React, { Suspense } from "react";

import { t } from "@/src/modules/experience/i18n";
import { AuthPageShell } from "@/src/modules/identity/ui/auth-page-shell";
import type { CredentialAuthPanelLabels } from "@/src/modules/identity/ui/credential-auth-panel";
import type { PhoneAuthFlowLabels } from "@/src/modules/identity/ui/phone-auth-flow";

import { getLocale } from "../../i18n";

export const metadata: Metadata = {
  title: "Sign In | Okkhor",
};

/**
 * The sign-in surface, ported from `okhor-new`'s `SignInScreen` (top bar / split auth card /
 * editorial grid / federated footer) while keeping the app's real authentication: the phone OTP
 * island in the editorial column and the credential login/register/reset island in the form column.
 * It lives inside the `(okhor)` route group so it renders with the `okhor-new` design foundation
 * (`theme.css`), exactly like the other ported screens (`ADR-010`).
 */
export default async function AuthPage() {
  const locale = await getLocale();

  const phoneLabels: PhoneAuthFlowLabels = {
    eyebrow: t(locale, "identity.phone.eyebrow"),
    title: t(locale, "identity.phone.title"),
    lead: t(locale, "identity.phone.lead"),
    trustOtp: t(locale, "identity.phone.trustOtp"),
    trustLogout: t(locale, "identity.phone.trustLogout"),
    trustBangla: t(locale, "identity.phone.trustBangla"),
    tipsTitle: t(locale, "identity.phone.tipsTitle"),
    tip1: t(locale, "identity.phone.tip1"),
    tip2: t(locale, "identity.phone.tip2"),
    tip3: t(locale, "identity.phone.tip3"),
    step1: t(locale, "identity.phone.step1"),
    step2: t(locale, "identity.phone.step2"),
    stepComplete: t(locale, "identity.phone.stepComplete"),
    loginConfirmed: t(locale, "identity.phone.loginConfirmed"),
    secureSignIn: t(locale, "identity.phone.secureSignIn"),
    quickLogout: t(locale, "identity.phone.quickLogout"),
    statusPhoneEntry: t(locale, "identity.phone.statusPhoneEntry"),
    statusOtpEntry: t(locale, "identity.phone.statusOtpEntry"),
    statusSuccess: t(locale, "identity.phone.statusSuccess"),
    errorInvalidPhone: t(locale, "identity.phone.errorInvalidPhone"),
    errorOtpLength: t(locale, "identity.phone.errorOtpLength"),
    errorOtpMismatch: t(locale, "identity.phone.errorOtpMismatch"),
    fieldPhone: t(locale, "identity.phone.fieldPhone"),
    numberReady: t(locale, "identity.phone.numberReady"),
    numberRequired: t(locale, "identity.phone.numberRequired"),
    defaultCountryNote: t(locale, "identity.phone.defaultCountryNote"),
    sendOtp: t(locale, "identity.phone.sendOtp"),
    codeSent: t(locale, "identity.phone.codeSent"),
    fieldOtp: t(locale, "identity.phone.fieldOtp"),
    placeholderOtp: t(locale, "identity.phone.placeholderOtp"),
    demoOtp: t(locale, "identity.phone.demoOtp"),
    resendIn: t(locale, "identity.phone.resendIn"),
    resendNow: t(locale, "identity.phone.resendNow"),
    verifyContinue: t(locale, "identity.phone.verifyContinue"),
    resendOtp: t(locale, "identity.phone.resendOtp"),
    changeNumber: t(locale, "identity.phone.changeNumber"),
    loginSuccessful: t(locale, "identity.phone.loginSuccessful"),
    successNote: t(locale, "identity.phone.successNote"),
    continueToSignIn: t(locale, "identity.phone.continueToSignIn"),
    requestedDestination: t(locale, "identity.phone.requestedDestination"),
  };

  const credentialLabels: CredentialAuthPanelLabels = {
    heading: t(locale, "identity.auth.signInTitle"),
    lead: t(locale, "identity.auth.signInLead"),
    forgotPassword: t(locale, "identity.auth.forgotPassword"),
    rememberSession: t(locale, "identity.auth.rememberSession"),
    orContinueWith: t(locale, "identity.auth.orContinueWith"),
    federatedUnavailable: t(locale, "identity.auth.federatedUnavailable"),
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
    resetIssued: t(locale, "identity.credential.resetIssued"),
    resetSent: t(locale, "identity.credential.resetSent"),
    resetRequestFailed: t(locale, "identity.credential.resetRequestFailed"),
    passwordUpdated: t(locale, "identity.credential.passwordUpdated"),
    resetConfirmFailed: t(locale, "identity.credential.resetConfirmFailed"),
    sessionCleared: t(locale, "identity.credential.sessionCleared"),
    continue: t(locale, "identity.credential.continue"),
    logout: t(locale, "identity.credential.logout"),
    fieldPhone: t(locale, "identity.credential.fieldPhone"),
    fieldDisplayName: t(locale, "identity.credential.fieldDisplayName"),
    fieldEmailOptional: t(locale, "identity.credential.fieldEmailOptional"),
    fieldPassword: t(locale, "identity.credential.fieldPassword"),
    fieldResetCode: t(locale, "identity.credential.fieldResetCode"),
    fieldNewPassword: t(locale, "identity.credential.fieldNewPassword"),
    signingIn: t(locale, "identity.credential.signingIn"),
    loginContinue: t(locale, "identity.credential.loginContinue"),
    creatingAccount: t(locale, "identity.credential.creatingAccount"),
    registerContinue: t(locale, "identity.credential.registerContinue"),
    sendingCode: t(locale, "identity.credential.sendingCode"),
    sendResetCode: t(locale, "identity.credential.sendResetCode"),
    updatingPassword: t(locale, "identity.credential.updatingPassword"),
    confirmReset: t(locale, "identity.credential.confirmReset"),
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
          <AuthPageShell credentialLabels={credentialLabels} phoneLabels={phoneLabels} />
        </Suspense>
      </main>

      <footer className="py-5 px-6 text-center text-[11px] text-outline">
        {t(locale, "identity.auth.federatedNote")}
      </footer>
    </div>
  );
}

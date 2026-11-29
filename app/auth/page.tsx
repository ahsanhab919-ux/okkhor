import React, { Suspense } from "react";
import Link from "next/link";

import { t } from "@/src/modules/experience/i18n";
import { BrandMark, Icon } from "@/src/modules/experience/ui";
import { AuthPageShell } from "@/src/modules/identity/ui/auth-page-shell";
import type { CredentialAuthPanelLabels } from "@/src/modules/identity/ui/credential-auth-panel";
import type { PhoneAuthFlowLabels } from "@/src/modules/identity/ui/phone-auth-flow";

import { getLocale } from "../i18n";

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
    requestFailed: t(locale, "identity.credential.requestFailed"),
    eyebrow: t(locale, "identity.credential.eyebrow"),
    title: t(locale, "identity.credential.title"),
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
    <div className="auth-page">
      <header className="auth-topbar">
        <BrandMark name={t(locale, "brand.name")} />
        <span className="auth-topbar__lang">
          <Icon className="icon-sm" name="globe" />
          {t(locale, "identity.auth.language")}
        </span>
      </header>

      <main className="auth-canvas">
        <div className="auth-ambient auth-ambient--primary" aria-hidden="true" />
        <div className="auth-ambient auth-ambient--tertiary" aria-hidden="true" />
        <div className="auth-column">
          <div className="auth-intro">
            <h1>{t(locale, "identity.auth.welcome")}</h1>
            <p>{t(locale, "identity.auth.intro")}</p>
          </div>
          <Suspense fallback={null}>
            <AuthPageShell credentialLabels={credentialLabels} phoneLabels={phoneLabels} />
          </Suspense>
        </div>
      </main>

      <footer className="auth-footer">
        <p>{t(locale, "identity.auth.copyright")}</p>
        <div className="auth-footer__links">
          <Link href="#privacy">{t(locale, "identity.auth.footerPrivacy")}</Link>
          <Link href="#terms">{t(locale, "identity.auth.footerTerms")}</Link>
          <Link href="#help">{t(locale, "identity.auth.footerHelp")}</Link>
        </div>
      </footer>
    </div>
  );
}

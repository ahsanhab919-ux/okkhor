import type { Metadata } from "next";
import React, { Suspense } from "react";

import { t } from "@/src/modules/experience/i18n";
import { buildSignupPlans } from "@/src/modules/experience/localize";
import { AuthCanvas } from "@/src/modules/identity/ui/auth-canvas";
import { AuthPageShell } from "@/src/modules/identity/ui/auth-page-shell";
import type { CredentialAuthPanelLabels } from "@/src/modules/identity/ui/credential-auth-panel";

import { getLocale } from "../../i18n-cookie";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string }>;
}): Promise<Metadata> {
  // The sign-in surface sits outside `[locale]`, so its document title comes from the
  // `okkhor_locale` cookie the edge writes when a locale-prefixed gated path redirects here
  // (`frontend-audit` Q3). The funnel is one route in two modes, so the title has to follow
  // `?mode=`: sign-up is reached as `/auth?mode=signup` (the same param
  // `credential-auth-panel.tsx` reads to open on the account form).
  const locale = await getLocale();
  const { mode } = await searchParams;

  return {
    title: t(locale, mode === "signup" ? "identity.auth.signUpMetaTitle" : "identity.auth.metaTitle"),
  };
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
    signUpTitle: t(locale, "identity.credential.signUpTitle"),
    forgotPassword: t(locale, "identity.auth.forgotPassword"),
    orContinueWith: t(locale, "identity.auth.orContinueWith"),
    orDivider: t(locale, "identity.auth.orDivider"),
    useSignInCode: t(locale, "identity.auth.useSignInCode"),
    codeLead: t(locale, "identity.auth.codeLead"),
    newToArchive: t(locale, "identity.auth.newToArchive"),
    createAccount: t(locale, "identity.auth.createAccount"),
    haveAccount: t(locale, "identity.credential.haveAccount"),
    signIn: t(locale, "identity.memberProfile.signIn"),
    requestFailed: t(locale, "identity.credential.requestFailed"),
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
    fieldEmailOrPhone: t(locale, "identity.credential.fieldEmailOrPhone"),
    invalidEmailOrPhone: t(locale, "identity.credential.invalidEmailOrPhone"),
    rememberMe: t(locale, "identity.credential.rememberMe"),
    fieldDisplayName: t(locale, "identity.credential.fieldDisplayName"),
    fieldPhoneOptional: t(locale, "identity.credential.fieldPhoneOptional"),
    fieldPassword: t(locale, "identity.credential.fieldPassword"),
    signingIn: t(locale, "identity.credential.signingIn"),
    loginContinue: t(locale, "identity.credential.loginContinue"),
    creatingAccount: t(locale, "identity.credential.creatingAccount"),
    registerContinue: t(locale, "identity.credential.registerContinue"),
    emailStepHint: t(locale, "identity.credential.emailStepHint"),
    passwordRequired: t(locale, "identity.credential.passwordRequired"),
    signInErrorAccount: t(locale, "identity.credential.signInErrorAccount"),
    signInRetry: t(locale, "identity.credential.signInRetry"),
    signup: {
      step: t(locale, "identity.credential.signup.step"),
      planTitle: t(locale, "identity.credential.signup.planTitle"),
      planGridTitle: t(locale, "identity.credential.signup.planGridTitle"),
      next: t(locale, "identity.credential.signup.next"),
      back: t(locale, "identity.credential.signup.back"),
      selectedPlan: t(locale, "identity.credential.signup.selectedPlan"),
      changePlan: t(locale, "identity.credential.signup.changePlan"),
      reassure: [
        t(locale, "account.plan.reassure.cancel"),
        t(locale, "account.plan.reassure.devices"),
        t(locale, "account.plan.reassure.switch"),
      ],
      mostPopular: t(locale, "account.plan.mostPopular"),
      termAria: t(locale, "account.plan.termAria"),
      termNames: {
        monthly: t(locale, "account.plan.term.monthly"),
        quarterly: t(locale, "account.plan.term.quarterly"),
        annual: t(locale, "account.plan.term.annual"),
      },
      choosePlan: t(locale, "account.plan.reassure.cta"),
    },
    unverified: {
      title: t(locale, "identity.credential.unverified.title"),
      lead: t(locale, "identity.credential.unverified.lead"),
      verify: t(locale, "identity.credential.unverified.verify"),
      createPassword: t(locale, "identity.credential.unverified.createPassword"),
      back: t(locale, "identity.credential.unverified.back"),
    },
    code: {
      sendCode: t(locale, "identity.credential.code.sendCode"),
      sending: t(locale, "identity.credential.code.sending"),
      verifyTitle: t(locale, "identity.credential.code.verifyTitle"),
      verifyLead: t(locale, "identity.credential.code.verifyLead"),
      fieldCode: t(locale, "identity.credential.code.fieldCode"),
      backToPassword: t(locale, "identity.credential.code.backToPassword"),
      changeIdentifier: t(locale, "identity.credential.code.changeIdentifier"),
      requestFailed: t(locale, "identity.credential.code.requestFailed"),
      confirmFailed: t(locale, "identity.credential.code.confirmFailed"),
    },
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
    <AuthCanvas
      footerLabels={{
        help: t(locale, "identity.auth.footerHelp"),
        privacy: t(locale, "identity.auth.footerPrivacy"),
        terms: t(locale, "identity.auth.footerTerms"),
        languageLabel: t(locale, "chrome.localeLabel"),
        copyright: t(locale, "identity.auth.copyright"),
      }}
      locale={locale}
    >
      <Suspense fallback={null}>
        <AuthPageShell
          credentialLabels={credentialLabels}
          locale={locale}
          plans={buildSignupPlans(locale)}
        />
      </Suspense>
    </AuthCanvas>
  );
}

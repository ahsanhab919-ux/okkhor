"use client";

import React from "react";
import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { TurnstileWidget } from "@/src/modules/platform/ui/turnstile-widget";

import { CodeInput } from "@/src/modules/identity/ui/code-input";
import {
  confirmLoginCode,
  ensureSession,
  getUserInitials,
  login,
  logoutSession,
  requestEmailVerification,
  requestLoginCode,
  type SessionPayload,
} from "@/src/modules/identity/client/session-client";
import { resolveSafeNextPath, SIGNUP_EMAIL_STORAGE_KEY } from "@/src/modules/identity/domain/auth-navigation";
import { PASSWORD_RESET_RESEND_COOLDOWN_SECONDS } from "@/src/modules/identity/domain/auth-config";
import { markSignInSting } from "@/src/modules/identity/ui/signin-sting";
import type { BillingTerm } from "@/src/modules/membership/domain/membership-tiers";
import type { Locale } from "@/src/modules/platform/domain/locale";
import { localizePath } from "@/src/modules/platform/domain/locale-path";

type CredentialMode = "login" | "signup" | "reset" | "unverified" | "code";
type ResetStep = "identify" | "verify" | "renew" | "done";
type CodeStep = "identify" | "verify";
/** The sign-up funnel's stages: Netflix's reassurance interstitial → the plan grid → the account form. */
type SignupStage = "reassure" | "planGrid" | "account";

type ApiErrorShape = {
  error?: {
    message?: string;
  };
};

const PRIMARY_BUTTON_CLASSES =
  "w-full py-3 rounded bg-primary !bg-[#0072d2] !text-white text-sm font-bold hover:!bg-[#0063e5] transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:ring-offset-2 focus-visible:ring-offset-black";
const SECONDARY_BUTTON_CLASSES =
  "w-full min-h-11 py-2.5 rounded bg-surface-container-high border border-outline-variant/35 text-xs font-bold text-on-surface hover:bg-surface-container-highest transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40";
/**
 * The funnel's two-column step layout. Netflix and Disney+ both put the step marker and heading in
 * the first column and the control in the second, and both widen that step out of a phone-width
 * measure on wide viewports — the same escape the plan grid has always used.
 */
const SIGNUP_STEP_CLASSES =
  "mx-auto flex w-full max-w-md flex-col gap-6 md:relative md:left-1/2 md:grid md:w-[46rem] md:max-w-[calc(100vw-3rem)] md:-translate-x-1/2 md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] md:items-start md:gap-10";
/**
 * The funnel's input treatment: the label rests inside the field and floats to its top edge on
 * focus or once the field holds a value, so a filled field never loses its label — the pattern
 * Netflix uses across sign-in and sign-up. The label stays a real `<label htmlFor>`, so every
 * control keeps its accessible name and tests keep resolving it by label text.
 *
 * The border is the field's only state signal: a hairline outline at rest, and a red one — set
 * alongside an inline reason — when the field is rejected, exactly the way Netflix marks a bad
 * field instead of leaving the reason in a detached alert.
 */
const FLOATING_INPUT_BASE_CLASSES =
  "peer w-full rounded bg-surface-container border px-4 pt-6 pb-2 text-sm text-on-surface transition-colors placeholder:text-transparent focus:outline-none focus-visible:ring-2";
const FLOATING_INPUT_RESTING_CLASSES =
  "border-outline-variant/35 focus:border-primary focus-visible:ring-primary/35";
const FLOATING_INPUT_INVALID_CLASSES =
  "border-error/60 focus:border-error focus-visible:ring-error/35";
const FLOATING_LABEL_CLASSES =
  "pointer-events-none absolute left-4 top-2 text-[11px] font-semibold text-on-surface-variant transition-all duration-150 peer-placeholder-shown:top-1/2 peer-placeholder-shown:-translate-y-1/2 peer-placeholder-shown:text-sm peer-placeholder-shown:font-normal peer-focus:top-2 peer-focus:translate-y-0 peer-focus:text-[11px] peer-focus:font-semibold peer-focus:text-primary peer-autofill:top-2 peer-autofill:translate-y-0 peer-autofill:text-[11px] peer-autofill:font-semibold";

/**
 * One labelled input on the credential screens; its label floats rather than sitting as a
 * placeholder. `invalid` swaps the resting outline for the error tone and flags the control to
 * assistive tech, so a rejected field reads as rejected whether or not the reason below is seen.
 */
function FloatingField({
  id,
  label,
  invalid = false,
  trailing,
  ...inputProps
}: { id: string; label: string; invalid?: boolean; trailing?: React.ReactNode } & Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "className" | "id" | "name" | "placeholder"
>) {
  return (
    <div className="relative">
      <input
        {...inputProps}
        aria-invalid={invalid || undefined}
        className={`${FLOATING_INPUT_BASE_CLASSES} ${trailing ? "pr-16" : ""} ${
          invalid ? FLOATING_INPUT_INVALID_CLASSES : FLOATING_INPUT_RESTING_CLASSES
        }`}
        id={id}
        name={id}
        placeholder=" "
      />
      <label className={FLOATING_LABEL_CLASSES} htmlFor={id}>
        {label}
      </label>
      {trailing ? (
        <div className="absolute right-3 top-1/2 -translate-y-1/2">{trailing}</div>
      ) : null}
    </div>
  );
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^\+?[\d\s\-()]{7,20}$/;
const PASSWORD_POLICY = /^(?=.*[A-Za-z])(?=.*\d).{8,128}$/;

function isValidEmailOrPhone(value: string): boolean {
  const trimmed = value.trim();
  if (EMAIL_PATTERN.test(trimmed)) {
    return true;
  }
  const digits = trimmed.replace(/\D/g, "");
  return PHONE_PATTERN.test(trimmed) && digits.length >= 7 && digits.length <= 15;
}

type PasswordStrength = "weak" | "fair" | "strong" | "";

function passwordStrength(password: string): PasswordStrength {
  if (!password) {
    return "";
  }

  let score = 0;

  if (password.length >= 8) {
    score += 1;
  }

  if (/[A-Za-z]/.test(password) && /\d/.test(password)) {
    score += 1;
  }

  if (password.length >= 12) {
    score += 1;
  }

  if (/[^A-Za-z0-9]/.test(password)) {
    score += 1;
  }

  if (score <= 1) {
    return "weak";
  }

  return score === 2 ? "fair" : "strong";
}

/**
 * One plan the sign-up funnel offers. Names, prices, and limit rows arrive pre-resolved
 * (`ADR-002`), so this island never reaches into the membership catalog or its policy objects.
 */
export type SignupPlanOption = {
  tier: "mobile" | "standard" | "premium";
  name: string;
  code: string;
  term: BillingTerm;
  /** The total charged for the selected term, formatted for the active language. */
  price: string;
  /** The comparison rows — same set, same order, on every card, exactly as the plan page lists them. */
  rows: { label: string; value: string }[];
};

/** The localized copy the credential island needs, resolved server-side (`ADR-002`). */
export type CredentialAuthPanelLabels = {
  heading: string;
  lead: string;
  signUpTitle: string;
  forgotPassword: string;
  orContinueWith: string;
  orDivider?: string;
  useSignInCode: string;
  codeLead: string;
  newToArchive: string;
  createAccount: string;
  haveAccount: string;
  signIn: string;
  requestFailed: string;
  statusInitial: string;
  sessionRestored: string;
  sessionFound: string;
  loginSuccess: string;
  loginFailed: string;
  registerSuccess: string;
  registerFailed: string;
  sessionCleared: string;
  continue: string;
  logout: string;
  fieldEmail: string;
  fieldEmailOrPhone?: string;
  invalidEmailOrPhone?: string;
  rememberMe?: string;
  fieldDisplayName: string;
  fieldPhoneOptional: string;
  fieldPassword: string;
  signingIn: string;
  loginContinue: string;
  creatingAccount: string;
  registerContinue: string;
  /** Shown in the register sub-view, before the remaining fields are revealed. */
  emailStepHint: string;
  /** The inline reason under the sign-in password field when it is left blank. */
  passwordRequired: string;
  /**
   * The enriched failure line under the sign-in alert. Netflix names the account and the ways out
   * ("Incorrect password for …"); this carries the address the member typed, since the server's own
   * message stays deliberately account-agnostic. Contains `{email}`.
   */
  signInErrorAccount: string;
  /** The "try again" action inside the enriched sign-in failure. */
  signInRetry: string;
  /**
   * The sign-up funnel. Netflix puts the plan chooser *before* the account form, so a new member
   * meets `Step 1` (plan), `Step 2` (account), and pays on `Step 3` (the plan page).
   */
  signup: {
    /** Contains `{current}` and `{total}`. */
    step: string;
    /** The reassurance interstitial's heading. */
    planTitle: string;
    /** The comparison grid's heading. */
    planGridTitle: string;
    /** The single advancing CTA on both plan screens. */
    next: string;
    /** Returns from the grid to the interstitial, and from the account step to the grid. */
    back: string;
    /** Names the plan the member is about to buy, on the account step. */
    selectedPlan: string;
    /** Returns from the account step to the grid. */
    changePlan: string;
    /** The reassurance bullets on the interstitial, reused from the plan page's copy. */
    reassure: string[];
    /** The ribbon on the recommended column. */
    mostPopular: string;
    termAria: string;
    termNames: Record<BillingTerm, string>;
    choosePlan: string;
  };
  /**
   * The branch a returning member meets when their password is right but their address is still
   * unproven: two ways out — prove the address, or set a new password.
   */
  unverified: {
    title: string;
    /** Contains `{email}`. */
    lead: string;
    verify: string;
    createPassword: string;
    back: string;
  };
  code?: {
    sendCode: string;
    sending: string;
    verifyTitle: string;
    /** Contains `{identifier}`. */
    verifyLead: string;
    fieldCode: string;
    backToPassword: string;
    changeIdentifier: string;
    requestFailed: string;
    confirmFailed: string;
  };
  reset: {
    title: string;
    step1Lead: string;
    sendCode: string;
    sending: string;
    step2Title: string;
    step2Lead: string;
    fieldCode: string;
    resend: string;
    resendIn: string;
    resent: string;
    changeEmail: string;
    back: string;
    step3Title: string;
    step3Lead: string;
    fieldNewPassword: string;
    fieldConfirmPassword: string;
    show: string;
    hide: string;
    strengthWeak: string;
    strengthFair: string;
    strengthStrong: string;
    strengthHint: string;
    mismatch: string;
    submit: string;
    updating: string;
    doneTitle: string;
    doneLead: string;
    doneCta: string;
    invalidEmail: string;
    requestFailed: string;
    confirmFailed: string;
  };
};

async function postJson(url: string, body: unknown, fallbackMessage: string) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  const payload = (await response.json()) as ApiErrorShape & Record<string, unknown>;

  if (!response.ok) {
    throw new Error(payload.error?.message || fallbackMessage);
  }

  return payload;
}

const FIELD_ERROR_CLASSES = "text-[11px] leading-relaxed text-error";

type StatusTone = "neutral" | "success" | "error";

/**
 * The one region every message funnels through, so a failure never appears as a stray line of red
 * text: neutral hints, success confirmations, and errors all share one shape and icon. `role="alert"`
 * is reserved for failures so a screen reader only interrupts for something that went wrong.
 */
function StatusAlert({ tone, message }: { tone: StatusTone; message: string }) {
  if (!message) {
    return null;
  }

  const toneClasses =
    tone === "error"
      ? "border-error/40 bg-error/5 text-error"
      : tone === "success"
        ? // Netflix's verified-state banner is green; the `--okkhor-success` token now backs it, so
          // the success tone reads as confirmed rather than as another primary-tinted notice.
          "border-success/40 bg-success/10 text-success"
        : "border-outline-variant/35 bg-surface-container-low text-on-surface-variant";
  const icon = tone === "error" ? "error" : tone === "success" ? "check_circle" : "info";

  return (
    <div
      className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${toneClasses}`}
      role={tone === "error" ? "alert" : "status"}
    >
      <span aria-hidden className="material-symbols-outlined text-base leading-none">
        {icon}
      </span>
      <span>{message}</span>
    </div>
  );
}

/**
 * The Netflix-shaped sign-in card with the app's real credential authentication underneath: one
 * card, no tab strip — email and password on one screen, a visible password recovery action,
 * and a "New to Okkhor?
 * Sign up" footer. Register and the three-screen password-reset wizard (email → code → new password
 * → done) are their own linked sub-views. The wizard keeps account-enumeration-safe copy, never
 * echoes a reset-token preview, and never pre-fills the new password into the sign-in form.
 *
 * There is no passwordless sign-in: the emailed-code reset wizard is the only code path, so the
 * disclosure does not offer a separate "Use a sign-in code" control that would only mirror it.
 */
export function CredentialAuthPanel({
  initialPhoneNumber,
  panelId,
  labels,
  plans,
  locale,
}: {
  initialPhoneNumber?: string;
  panelId?: string;
  labels: CredentialAuthPanelLabels;
  /** The plan columns the sign-up funnel compares, resolved server-side (`ADR-002`). */
  plans: SignupPlanOption[];
  /** The active locale, so the funnel's hand-off to the plan page keeps the member's language. */
  locale: Locale;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedNextPath = searchParams.get("next");
  const nextPath = useMemo(() => resolveSafeNextPath(requestedNextPath, "/archive"), [requestedNextPath]);
  const opensAccountForm = searchParams.get("mode") === "signup";
  const planPath = localizePath(locale, "/account/plan");

  const isProd = process.env.NODE_ENV === "production";
  const [mode, setModeRaw] = useState<CredentialMode>(opensAccountForm ? "signup" : "login");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [statusTone, setStatusTone] = useState<StatusTone>("neutral");
  const [loading, setLoading] = useState(false);
  const [activeSession, setActiveSession] = useState<SessionPayload | null>(null);
  const [signupStage, setSignupStage] = useState<SignupStage>(opensAccountForm ? "account" : "reassure");
  const [signupTerm, setSignupTerm] = useState<BillingTerm>("monthly");
  const [signupTier, setSignupTier] = useState<SignupPlanOption["tier"]>("premium");
  const [selectedPlanCode, setSelectedPlanCode] = useState("");

  // Reset wizard & passwordless sign-in code flow.
  const [resetStep, setResetStep] = useState<ResetStep>("identify");
  const [resetCode, setResetCode] = useState("");
  const [codeStep, setCodeStep] = useState<CodeStep>("identify");
  const [loginCode, setLoginCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showSignInPassword, setShowSignInPassword] = useState(false);
  const [showRegisterPassword, setShowRegisterPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [emailError, setEmailError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  /** The sign-in error names the address that was tried and offers a retry. */
  const [signInError, setSignInError] = useState<{ email: string; message: string } | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);

  function setMode(mode: CredentialMode) {
    setModeRaw(mode);
    setSignupStage("reassure");
    setResetStep("identify");
    setCodeStep("identify");
    setLoginCode("");
    setShowSignInPassword(false);
    setShowRegisterPassword(false);
    setSecondsLeft(0);
    setEmailError("");
    setPasswordError("");
    setSignInError(null);
    setStatusTone("neutral");
    // The reset wizard's first screen carries its own lead copy, and the sign-in screen carries none
    // (Netflix shows no standing status line), so the shared region only reports a real event.
    setStatusMessage("");
  }

  const codeLabels = {
    sendCode: labels.code?.sendCode ?? "Send Sign-In Code",
    sending: labels.code?.sending ?? labels.reset.sending,
    verifyTitle: labels.code?.verifyTitle ?? "Enter your sign-in code",
    verifyLead:
      labels.code?.verifyLead ??
      "If an account matches {identifier}, we sent a 6-digit sign-in code.",
    fieldCode: labels.code?.fieldCode ?? "Sign-in code",
    backToPassword: labels.code?.backToPassword ?? "Back to password sign-in",
    changeIdentifier: labels.code?.changeIdentifier ?? "Change email or mobile",
    requestFailed: labels.code?.requestFailed ?? labels.requestFailed,
    confirmFailed: labels.code?.confirmFailed ?? labels.requestFailed,
  };
  const fieldEmailOrPhoneLabel = labels.fieldEmailOrPhone ?? "Email or mobile number";
  const invalidEmailOrPhoneLabel =
    labels.invalidEmailOrPhone ?? "Enter a valid email address or mobile number.";
  const rememberMeLabel = labels.rememberMe ?? "Remember me";
  const orDividerLabel = labels.orDivider ?? "OR";
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);

  // The recommended column is pre-selected the way Netflix pre-selects its "Most Popular" plan, so a
  // new member can advance without first hunting for the choice; they can still change it on the grid.
  const selectedPlan = plans.find((plan) => plan.code === selectedPlanCode) ?? null;
  const visiblePlans = plans.filter((plan) => plan.term === signupTerm);
  const previewPlan = visiblePlans.find((plan) => plan.tier === signupTier) ?? visiblePlans[0];

  useEffect(() => {
    if (!opensAccountForm) return;
    try {
      const draftEmail = sessionStorage.getItem(SIGNUP_EMAIL_STORAGE_KEY);
      if (draftEmail) {
        sessionStorage.removeItem(SIGNUP_EMAIL_STORAGE_KEY);
        setEmail((current) => current || draftEmail);
      }
    } catch {
      // The email field remains editable when browser storage is unavailable.
    }
  }, [opensAccountForm]);

  useEffect(() => {
    if (secondsLeft <= 0) {
      return;
    }

    const timer = setInterval(() => {
      setSecondsLeft((value) => (value <= 1 ? 0 : value - 1));
    }, 1000);

    return () => clearInterval(timer);
  }, [secondsLeft]);

  useEffect(() => {
    // New visitors arriving from landing "Get Started" (`?mode=signup`) do not hold a session;
    // skipping the eager probe while in signup mode prevents two noisy 401 console errors on mount.
    if (mode === "signup") {
      return;
    }

    let active = true;

    async function loadExistingSession() {
      try {
        const session = await ensureSession();

        if (!active) {
          return;
        }

        setActiveSession(session);
        setStatusTone("success");
        if (!session.user.emailVerifiedAt) {
          router.replace(`/auth/verify?${new URLSearchParams({ next: nextPath })}`);
          return;
        }
        if (requestedNextPath) {
          setStatusMessage(labels.sessionRestored.replace("{name}", session.user.displayName));
          router.replace(nextPath);
          router.refresh();
          return;
        }

        setStatusMessage(labels.sessionFound.replace("{name}", session.user.displayName));
      } catch {
        if (active) {
          setActiveSession(null);
        }
      }
    }

    void loadExistingSession();

    return () => {
      active = false;
    };
  }, [mode, nextPath, requestedNextPath, router, labels.sessionRestored, labels.sessionFound]);

  /**
   * The sign-in form's inline gate: an address that is not an address, or a blank password, is
   * rejected in place — under its own field — before the request, mirroring Netflix's per-field
   * validation, so the reason never arrives as a detached line far from the field it belongs to.
   */
  function validateCredentials(): boolean {
    let valid = true;

    if (!isValidEmailOrPhone(email)) {
      setEmailError(invalidEmailOrPhoneLabel);
      valid = false;
    }

    if (!password) {
      setPasswordError(labels.passwordRequired);
      valid = false;
    }

    return valid;
  }

  function completeAuthenticatedRedirect(nextAction?: string, profileCount?: number) {
    setStatusTone("success");
    setStatusMessage(labels.loginSuccess);
    markSignInSting();

    if (nextAction === "choose_plan") {
      const nextUrl = new URL(nextPath, window.location.origin);
      const isPlanDestination = nextUrl.pathname === planPath || nextUrl.pathname === "/account/plan";
      router.replace(isPlanDestination ? nextPath : `${planPath}?next=${encodeURIComponent(nextPath)}`);
      router.refresh();
      return;
    }

    if ((profileCount ?? 0) > 1) {
      const profilesPath = localizePath(locale, "/profiles");
      router.replace(`${profilesPath}?next=${encodeURIComponent(nextPath)}`);
      router.refresh();
      return;
    }

    router.replace(nextPath);
    router.refresh();
  }

  async function handleLogin() {
    setSignInError(null);

    if (!validateCredentials()) {
      return;
    }

    setLoading(true);

    try {
      const result = await login(email.trim(), password, "member", rememberMe, turnstileToken);

      if (result.status === "step_up_required") {
        // 2d §6.8: an unrecognised device needs the emailed/SMS code first. Forward the masked
        // destination the login response produced so the step-up screen can name where it went; the
        // values are already masked, so no raw contact point is placed in the URL (D-8).
        const params = new URLSearchParams({ next: nextPath });

        params.set("to", result.destinations.email);

        if (result.destinations.phoneNumber) {
          params.set("also", "phone");
        }

        router.replace(`/auth/step-up?${params.toString()}`);
        return;
      }

      if (result.status === "totp_required" || result.status === "totp_enroll_required") {
        // WP-C C2: an admin is routed to the dedicated screen; the `okkhor_admin_totp` cookie
        // carries the second-factor handle across.
        router.replace(`/auth/admin?next=${encodeURIComponent(nextPath)}`);
        return;
      }

      if (result.status === "email_unverified") {
        // The password is right but the address is unproven (2b §6.5). Instead of sending the
        // member to a destination their session cannot open, the card offers the two ways out.
        setMode("unverified");
        return;
      }

      if (result.nextAction === "choose_plan" || result.status === "authenticated") {
        completeAuthenticatedRedirect(result.nextAction, result.profileCount);
        return;
      }
    } catch (error) {
      // The server's message stays account-agnostic on purpose — it is the same for a wrong password
      // and a wrong portal, so neither is an enumeration oracle — so the panel pairs it with the
      // address the member typed and the ways out, rather than leaking a server-side verdict.
      setSignInError({
        email: email.trim(),
        message: error instanceof Error ? error.message : labels.loginFailed,
      });
    } finally {
      setLoading(false);
    }
  }

  async function handleRequestLoginCode(isResend = false) {
    if (!isValidEmailOrPhone(email)) {
      setEmailError(invalidEmailOrPhoneLabel);
      return;
    }

    setEmailError("");
    setLoading(true);

    try {
      const payload = await requestLoginCode(email.trim());
      if (!isProd && payload.codePreview) {
        console.info("[auth] sign-in code preview (dev only):", payload.codePreview);
      }
      setStatusTone("neutral");
      setStatusMessage(isResend ? labels.reset.resent : "");
      setCodeStep("verify");
      setSecondsLeft(PASSWORD_RESET_RESEND_COOLDOWN_SECONDS);
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : codeLabels.requestFailed);
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirmLoginCode() {
    if (loginCode.length !== 6) {
      return;
    }

    setLoading(true);

    try {
      const result = await confirmLoginCode(email.trim(), loginCode, rememberMe);

      if (result.status === "email_unverified") {
        setMode("unverified");
        return;
      }

      if (result.status === "step_up_required") {
        const params = new URLSearchParams({ next: nextPath });
        params.set("to", result.destinations.email);
        if (result.destinations.phoneNumber) {
          params.set("also", "phone");
        }
        router.replace(`/auth/step-up?${params.toString()}`);
        return;
      }

      if (result.status === "authenticated") {
        setLoginCode("");
        completeAuthenticatedRedirect(result.nextAction, result.profileCount);
        return;
      }
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : codeLabels.confirmFailed);
    } finally {
      setLoading(false);
    }
  }

  /**
   * The unproven-address branch's primary action: re-send the confirmation code to the address on
   * file. The session minted during the sign-in attempt is the actor, so `/api/auth/verify-email`
   * resolves it with the unverified allowance (2b §6.5).
   */
  async function handleResendVerification() {
    setLoading(true);

    try {
      await requestEmailVerification();
      router.replace(`/auth/verify?${new URLSearchParams({ next: nextPath, sent: "1" })}`);
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.requestFailed);
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister() {
    if (!PASSWORD_POLICY.test(password)) {
      setPasswordError(labels.reset.strengthHint);
      return;
    }

    setPasswordError("");
    setLoading(true);

    try {
      await postJson(
        "/api/auth/register",
        {
          email,
          displayName,
          password,
          locale: locale === "en" ? "en-BD" : "bn-BD",
          roles: ["learner"],
          phoneNumber: initialPhoneNumber?.trim() || undefined,
          ...(turnstileToken ? { turnstileToken } : {}),
        },
        labels.requestFailed,
      );
      markSignInSting();
      setStatusTone("success");
      setStatusMessage(labels.registerSuccess);
      const destination = selectedPlan
        ? `${planPath}?${new URLSearchParams({ plan: selectedPlan.code, next: nextPath, step: "payment" })}`
        : nextPath;
      // Account creation has succeeded even if delivery fails. The verification screen can retry.
      const delivery = await requestEmailVerification().catch(() => undefined);
      router.replace(`/auth/verify?${new URLSearchParams({ next: destination, sent: delivery?.sent ? "1" : "0" })}`);
      router.refresh();
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.registerFailed);
      setTurnstileToken(null);
      setTurnstileResetKey((k) => k + 1);
    } finally {
      setLoading(false);
    }
  }

  /** Screen 1 primary + screen 2 resend: request a reset code. Never reveals whether the email exists. */
  async function requestResetCode(isResend = false) {
    setLoading(true);

    try {
      const payload = (await postJson(
        "/api/auth/password-reset/request",
        { email },
        labels.reset.requestFailed,
      )) as {
        resetTokenPreview?: string;
      };

      // D3: the dev `resetTokenPreview` is a backend convenience, never a user-facing value. Log it
      // only outside production and never render it into an input.
      if (!isProd && payload.resetTokenPreview) {
        console.info("[auth] reset token preview (dev only):", payload.resetTokenPreview);
      }

      setStatusTone("neutral");
      // The verify screen carries its own neutral lead copy; the status line only reports a resend.
      setStatusMessage(isResend ? labels.reset.resent : "");
      setResetStep("verify");
      setSecondsLeft(PASSWORD_RESET_RESEND_COOLDOWN_SECONDS);
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.reset.requestFailed);
    } finally {
      setLoading(false);
    }
  }

  function handleResetIdentify() {
    if (!EMAIL_PATTERN.test(email.trim())) {
      setEmailError(labels.reset.invalidEmail);
      return;
    }

    setEmailError("");
    void requestResetCode();
  }

  function handleResetVerify() {
    if (resetCode.length !== 6) {
      return;
    }

    setStatusTone("neutral");
    setStatusMessage("");
    setResetStep("renew");
  }

  async function handleResetConfirm() {
    if (!PASSWORD_POLICY.test(newPassword) || newPassword !== confirmPassword) {
      return;
    }

    setLoading(true);

    try {
      const result = (await postJson(
        "/api/auth/password-reset/confirm",
        { email, token: resetCode, newPassword },
        labels.reset.confirmFailed,
      )) as { status?: string; nextAction?: string; profileCount?: number };

      if (result.status === "authenticated") {
        setNewPassword("");
        setConfirmPassword("");
        setResetCode("");
        completeAuthenticatedRedirect(result.nextAction, result.profileCount);
        return;
      }

      setStatusTone("success");
      setStatusMessage("");
      setResetStep("done");
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.reset.confirmFailed);
    } finally {
      setLoading(false);
    }
  }

  function backToSignIn() {
    setNewPassword("");
    setConfirmPassword("");
    setResetCode("");
    setMode("login");
  }

  // Email-first progressive disclosure (Netflix sign-up): in the register sub-view the remaining
  // fields stay hidden until the identifier looks like an address, so the form shows one decision at
  // a time. The sign-in view keeps both fields in view, exactly like Netflix.
  const emailLooksValid = EMAIL_PATTERN.test(email.trim());

  const strength = passwordStrength(newPassword);
  const strengthLabel =
    strength === "weak"
      ? labels.reset.strengthWeak
      : strength === "fair"
        ? labels.reset.strengthFair
        : strength === "strong"
          ? labels.reset.strengthStrong
          : "";
  const strengthWidth = strength === "weak" ? "33%" : strength === "fair" ? "66%" : "100%";
  const strengthColor =
    strength === "weak" ? "bg-error" : strength === "fair" ? "bg-primary/60" : "bg-primary";
  const passwordValid = PASSWORD_POLICY.test(newPassword);
  const passwordsMatch = newPassword.length > 0 && newPassword === confirmPassword;
  const canSubmitRenew = passwordValid && passwordsMatch;

  // The register form hardens the new password the same way the reset wizard does.
  const registerStrength = passwordStrength(password);
  const registerStrengthLabel =
    registerStrength === "weak"
      ? labels.reset.strengthWeak
      : registerStrength === "fair"
        ? labels.reset.strengthFair
        : registerStrength === "strong"
          ? labels.reset.strengthStrong
          : "";
  const registerStrengthWidth =
    registerStrength === "weak" ? "33%" : registerStrength === "fair" ? "66%" : "100%";
  const registerStrengthColor =
    registerStrength === "weak" ? "bg-error" : registerStrength === "fair" ? "bg-primary/60" : "bg-primary";
  const registerPasswordValid = PASSWORD_POLICY.test(password);

  /** Netflix's `Step X of Y` marker: the plan chooser (both its screens) is 1, the account form 2. */
  const signupStepLabel = (current: number) =>
    labels.signup.step.replace("{current}", String(current)).replace("{total}", "3");

  if (mode === "code") {
    return (
      <section className="space-y-6" id={panelId}>
        <StatusAlert message={statusMessage} tone={statusTone} />

        {codeStep === "identify" ? (
          <form
            className="space-y-4"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void handleRequestLoginCode();
            }}
          >
            <div>
              <h1 className="font-headline font-extrabold text-3xl sm:text-4xl text-on-surface">
                {labels.useSignInCode}
              </h1>
              <p className="text-xs text-on-surface-variant mt-1">{labels.codeLead}</p>
            </div>

            <div className="space-y-1.5">
              <FloatingField
                autoComplete="username"
                id="login-code-email"
                inputMode="email"
                invalid={Boolean(emailError)}
                label={fieldEmailOrPhoneLabel}
                onChange={(event) => {
                  setEmail(event.target.value);
                  setEmailError("");
                }}
                type="text"
                value={email}
              />
              {emailError ? (
                <p className={FIELD_ERROR_CLASSES} role="alert">
                  {emailError}
                </p>
              ) : null}
            </div>

            <TurnstileWidget
          action="login"
          onToken={setTurnstileToken}
          resetKey={turnstileResetKey}
        />

        <button className={PRIMARY_BUTTON_CLASSES} disabled={loading} type="submit">
              {loading ? codeLabels.sending : codeLabels.sendCode}
            </button>

            <div className="text-center">
              <button
                className="text-xs font-semibold text-on-surface-variant hover:text-on-surface"
                onClick={() => setMode("login")}
                type="button"
              >
                {codeLabels.backToPassword}
              </button>
            </div>
          </form>
        ) : (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              void handleConfirmLoginCode();
            }}
          >
            <div>
              <h1 className="font-headline font-extrabold text-3xl sm:text-4xl text-on-surface">
                {codeLabels.verifyTitle}
              </h1>
              <p className="text-xs text-on-surface-variant mt-1">
                {codeLabels.verifyLead.replace("{identifier}", email.trim())}
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-on-surface-variant" htmlFor="login-code-otp">
                {codeLabels.fieldCode}
              </label>
              <CodeInput
                ariaLabel={codeLabels.fieldCode}
                autoFocus
                disabled={loading}
                id="login-code-otp"
                onChange={setLoginCode}
                value={loginCode}
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-on-surface-variant cursor-pointer select-none">
              <input
                checked={rememberMe}
                className="h-4 w-4 rounded border-outline-variant bg-surface-container accent-primary"
                id="login-code-remember-me"
                onChange={(event) => setRememberMe(event.target.checked)}
                type="checkbox"
              />
              <span>{rememberMeLabel}</span>
            </label>

            <button
              className={PRIMARY_BUTTON_CLASSES}
              disabled={loading || loginCode.length !== 6}
              type="submit"
            >
              {loading ? labels.signingIn : labels.loginContinue}
            </button>

            <div className="flex items-center justify-between text-xs">
              <button
                className="font-semibold text-primary hover:underline disabled:opacity-50"
                disabled={loading || secondsLeft > 0}
                onClick={() => void handleRequestLoginCode(true)}
                type="button"
              >
                {secondsLeft > 0
                  ? labels.reset.resendIn.replace("{seconds}", String(secondsLeft))
                  : labels.reset.resend}
              </button>
              <button
                className="font-semibold text-on-surface-variant hover:text-on-surface"
                onClick={() => {
                  setCodeStep("identify");
                  setLoginCode("");
                  setStatusTone("neutral");
                  setStatusMessage("");
                }}
                type="button"
              >
                {codeLabels.changeIdentifier}
              </button>
            </div>

            <div className="text-center">
              <button
                className="text-xs font-semibold text-on-surface-variant hover:text-on-surface"
                onClick={() => setMode("login")}
                type="button"
              >
                {codeLabels.backToPassword}
              </button>
            </div>
          </form>
        )}
      </section>
    );
  }

  if (mode === "reset") {
    return (
      <section className="space-y-6" id={panelId}>
        {resetStep !== "done" ? <StatusAlert message={statusMessage} tone={statusTone} /> : null}

        {resetStep === "identify" ? (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              handleResetIdentify();
            }}
          >
            <div>
              <h1 className="font-headline font-extrabold text-3xl sm:text-4xl text-on-surface">
                {labels.reset.title}
              </h1>
              <p className="text-xs text-on-surface-variant mt-1">{labels.reset.step1Lead}</p>
            </div>

            <div className="space-y-1.5">
              <FloatingField
                autoComplete="email"
                id="reset-email"
                label={labels.fieldEmail}
                onChange={(event) => setEmail(event.target.value)}
                type="email"
                value={email}
              />
              {emailError ? (
                <p className={FIELD_ERROR_CLASSES} role="alert">
                  {emailError}
                </p>
              ) : null}
            </div>

            <TurnstileWidget
          action="login"
          onToken={setTurnstileToken}
          resetKey={turnstileResetKey}
        />

        <button className={PRIMARY_BUTTON_CLASSES} disabled={loading} type="submit">
              {loading ? labels.reset.sending : labels.reset.sendCode}
            </button>

            <div className="text-center">
              <button
                className="text-xs font-semibold text-on-surface-variant hover:text-on-surface"
                onClick={backToSignIn}
                type="button"
              >
                {labels.reset.doneCta}
              </button>
            </div>
          </form>
        ) : null}

        {resetStep === "verify" ? (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              handleResetVerify();
            }}
          >
            <div>
              <h1 className="font-headline font-extrabold text-3xl sm:text-4xl text-on-surface">
                {labels.reset.step2Title}
              </h1>
              <p className="text-xs text-on-surface-variant mt-1">{labels.reset.step2Lead}</p>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-on-surface-variant" htmlFor="reset-code">
                {labels.reset.fieldCode}
              </label>
              <CodeInput
                ariaLabel={labels.reset.fieldCode}
                autoFocus
                disabled={loading}
                id="reset-code"
                onChange={setResetCode}
                value={resetCode}
              />
            </div>

            <button className={PRIMARY_BUTTON_CLASSES} disabled={loading || resetCode.length !== 6} type="submit">
              {labels.continue}
            </button>

            <div className="flex items-center justify-between text-xs">
              <button
                className="font-semibold text-primary hover:underline disabled:opacity-50"
                disabled={loading || secondsLeft > 0}
                onClick={() => void requestResetCode(true)}
                type="button"
              >
                {secondsLeft > 0
                  ? labels.reset.resendIn.replace("{seconds}", String(secondsLeft))
                  : labels.reset.resend}
              </button>
              <button
                className="font-semibold text-on-surface-variant hover:text-on-surface"
                onClick={() => {
                  setResetStep("identify");
                  setStatusTone("neutral");
                  setStatusMessage("");
                }}
                type="button"
              >
                {labels.reset.changeEmail}
              </button>
            </div>

            <div className="text-center">
              <button
                className="text-xs font-semibold text-on-surface-variant hover:text-on-surface"
                onClick={() => setResetStep("identify")}
                type="button"
              >
                {labels.reset.back}
              </button>
            </div>
          </form>
        ) : null}

        {resetStep === "renew" ? (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              void handleResetConfirm();
            }}
          >
            <div>
              <h1 className="font-headline font-extrabold text-3xl sm:text-4xl text-on-surface">
                {labels.reset.step3Title}
              </h1>
              <p className="text-xs text-on-surface-variant mt-1">{labels.reset.step3Lead}</p>
            </div>

            <div className="space-y-1.5">
              <FloatingField
                autoComplete="new-password"
                id="new-password"
                invalid={Boolean(newPassword) && !passwordValid}
                label={labels.reset.fieldNewPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                type={showPassword ? "text" : "password"}
                value={newPassword}
              />
              {newPassword ? (
                <div className="space-y-1">
                  <div className="h-1.5 w-full rounded-full bg-surface-container-high overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${strengthColor}`}
                      style={{ width: strengthWidth }}
                    />
                  </div>
                  <p className="text-[11px] text-on-surface-variant">{strengthLabel}</p>
                </div>
              ) : (
                <p className="text-[11px] text-on-surface-variant">{labels.reset.strengthHint}</p>
              )}
              {newPassword && !passwordValid ? (
                <p className={FIELD_ERROR_CLASSES} role="alert">
                  {labels.reset.strengthHint}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <div className="flex-1">
                  <FloatingField
                    autoComplete="new-password"
                    id="confirm-password"
                    label={labels.reset.fieldConfirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    type={showPassword ? "text" : "password"}
                    value={confirmPassword}
                  />
                </div>
                <button
                  className="shrink-0 px-3 py-2.5 rounded-xl bg-surface-container-high border border-outline-variant/35 text-xs font-bold text-on-surface hover:bg-surface-container-highest transition-colors"
                  onClick={() => setShowPassword((value) => !value)}
                  type="button"
                >
                  {showPassword ? labels.reset.hide : labels.reset.show}
                </button>
              </div>
              {confirmPassword && !passwordsMatch ? (
                <p className={FIELD_ERROR_CLASSES} role="alert">
                  {labels.reset.mismatch}
                </p>
              ) : null}
            </div>

            <button className={PRIMARY_BUTTON_CLASSES} disabled={loading || !canSubmitRenew} type="submit">
              {loading ? labels.reset.updating : labels.reset.submit}
            </button>

            <div className="text-center">
              <button
                className="text-xs font-semibold text-on-surface-variant hover:text-on-surface"
                onClick={() => setResetStep("verify")}
                type="button"
              >
                {labels.reset.back}
              </button>
            </div>
          </form>
        ) : null}

        {resetStep === "done" ? (
          <div className="space-y-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/15 text-primary">
              <span className="material-symbols-outlined">check</span>
            </div>
            <div>
              <h1 className="font-headline font-extrabold text-3xl sm:text-4xl text-on-surface">
                {labels.reset.doneTitle}
              </h1>
              <p className="text-xs text-on-surface-variant mt-1">{labels.reset.doneLead}</p>
            </div>
            <button className={PRIMARY_BUTTON_CLASSES} onClick={backToSignIn} type="button">
              {labels.reset.doneCta}
            </button>
          </div>
        ) : null}
      </section>
    );
  }

  if (mode === "unverified") {
    // The password checked out but the address is still unproven (2b §6.5): the card names what was
    // sent and offers the two ways out — resend the confirmation, or set a new password instead.
    return (
      <section className="space-y-6" id={panelId}>
        <div className="space-y-2">
          <h1 className="font-headline font-extrabold text-3xl sm:text-4xl text-on-surface">
            {labels.unverified.title}
          </h1>
          <p className="text-sm text-on-surface-variant">
            {labels.unverified.lead.replace("{email}", email)}
          </p>
        </div>

        <StatusAlert message={statusMessage} tone={statusTone} />

        <div className="space-y-3">
          <button
            className={PRIMARY_BUTTON_CLASSES}
            disabled={loading}
            onClick={() => void handleResendVerification()}
            type="button"
          >
            {loading ? labels.reset.sending : labels.unverified.verify}
          </button>

          <button
            className={SECONDARY_BUTTON_CLASSES}
            onClick={() => setMode("reset")}
            type="button"
          >
            {labels.unverified.createPassword}
          </button>

          <div className="text-center">
            <button
              className="text-xs font-semibold text-on-surface-variant hover:text-on-surface"
              onClick={() => setMode("login")}
              type="button"
            >
              {labels.unverified.back}
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (mode === "signup") {
    // `Step 1` — the reassurance interstitial: the same promises the plan page leads with, and one
    // `Next` to the grid, exactly the way Netflix opens sign-up on "Choose your plan".
    if (signupStage === "reassure") {
      return (
        <section className={SIGNUP_STEP_CLASSES} id={panelId}>
          <div className="space-y-6">
            {/* Netflix opens sign-up under a circled check — the reassurance that precedes the plan
                ask — with the step marker and the heading beneath it. */}
            <span
              aria-hidden
              className="material-symbols-outlined block text-[2.5rem] leading-none text-primary"
            >
              check_circle
            </span>

            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wide text-primary">{signupStepLabel(1)}</p>
              <h1 className="font-headline font-extrabold text-3xl sm:text-4xl text-on-surface">
                {labels.signup.planTitle}
              </h1>
            </div>
          </div>

          <div className="space-y-6">
            <ul className="space-y-3">
              {labels.signup.reassure.map((line) => (
                <li key={line} className="flex items-start gap-3 text-sm text-on-surface-variant">
                  <span aria-hidden className="material-symbols-outlined text-lg leading-none text-primary">
                    check
                  </span>
                  <span>{line}</span>
                </li>
              ))}
            </ul>

            <button
              className={PRIMARY_BUTTON_CLASSES}
              onClick={() => setSignupStage("planGrid")}
              type="button"
            >
              {labels.signup.next}
            </button>

            <p className="text-center text-xs text-on-surface-variant md:text-left">
              {labels.haveAccount}{" "}
              <button
                className="font-bold text-primary hover:underline"
                onClick={() => setMode("login")}
                type="button"
              >
                {labels.signIn}
              </button>
            </p>
          </div>
        </section>
      );
    }

    // `Step 1` — the comparison grid. Disney+ paints each column as a flat `bg-surface-container`
    // card with the plan name on its body, rings the selected one in the primary light, and advances
    // with one shared `Next`.
    if (signupStage === "planGrid") {
      return (
        <section className="space-y-6" id={panelId}>
          {/* The heading rides the *same* `46rem` escape as the grid it introduces. Boxed at a
              phone width it wrapped into a cramped rag that the wider grid below made look wrong. */}
          <div className="space-y-2 text-center md:relative md:left-1/2 md:w-[46rem] md:max-w-[calc(100vw-3rem)] md:-translate-x-1/2">
            <p className="text-xs font-bold uppercase tracking-wide text-primary">{signupStepLabel(1)}</p>
            <h1 className="font-headline font-extrabold text-3xl sm:text-4xl text-on-surface">
              {labels.signup.planGridTitle}
            </h1>
          </div>

          <div role="group" aria-label={labels.signup.termAria} className="grid grid-cols-3 gap-2">
            {(["monthly", "quarterly", "annual"] as const).map((term) => (
              <button
                key={term}
                aria-pressed={signupTerm === term}
                className={`rounded border px-3 py-3 text-xs font-bold transition-colors ${
                  signupTerm === term
                    ? "border-primary bg-surface-container text-on-surface"
                    : "border-outline-variant bg-surface-container-low text-on-surface-variant hover:border-outline"
                }`}
                onClick={() => setSignupTerm(term)}
                type="button"
              >
                {labels.signup.termNames[term]}
              </button>
            ))}
          </div>

          {/* Three columns cannot live in a phone-width column, so the grid steps outside it *itself*
              on `md`+ rather than forcing every other step of the funnel to be wide. */}
          <div className="md:relative md:left-1/2 md:w-[46rem] md:max-w-[calc(100vw-3rem)] md:-translate-x-1/2">
            <ul className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {visiblePlans.map((plan) => {
                const isSelected = plan.code === previewPlan?.code;

                return (
                  <li key={plan.code}>
                    <label
                      className={`flex h-full cursor-pointer flex-col overflow-hidden rounded border bg-surface-container transition-all duration-150 ${
                        isSelected
                          ? "border-primary shadow-lg shadow-primary/20"
                          : "border-outline-variant hover:-translate-y-0.5 hover:border-outline"
                      }`}
                    >
                      <input
                        checked={isSelected}
                        className="sr-only"
                        name="signup-plan"
                        onChange={() => setSignupTier(plan.tier)}
                        type="radio"
                        value={plan.code}
                      />
                      {/* Disney+'s plan cards carry the plan name on the card body itself, with the
                          price and the comparison rows beneath it — no gradient header band. */}
                      <div className="flex min-h-[3.25rem] items-center justify-between gap-2 border-b border-outline-variant px-5 py-3">
                        <strong className="font-headline text-base font-bold text-on-surface">
                          {plan.name}
                        </strong>
                        {plan.tier === "premium" ? (
                          <span className="rounded-full bg-secondary-container px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-on-secondary-container">
                            {labels.signup.mostPopular}
                          </span>
                        ) : null}
                      </div>
                      <div className="flex items-start justify-between gap-3 border-b border-outline-variant/20 px-5 py-4">
                        <p className="font-headline text-2xl font-bold text-on-surface">{plan.price}</p>
                        <span
                          aria-hidden
                          className={`mt-1.5 h-4 w-4 shrink-0 rounded-full border ${
                            isSelected ? "border-primary bg-primary" : "border-outline-variant"
                          }`}
                        />
                      </div>
                      <dl className="flex flex-1 flex-col gap-1.5 px-5 py-4 text-xs text-on-surface-variant">
                        {plan.rows.map((row) => (
                          <div key={row.label} className="flex items-start justify-between gap-3">
                            <dt>{row.label}</dt>
                            <dd className="text-right font-semibold text-on-surface">{row.value}</dd>
                          </div>
                        ))}
                      </dl>
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="mx-auto flex w-full max-w-md flex-col gap-3">
            <button
              className={PRIMARY_BUTTON_CLASSES}
              disabled={!previewPlan}
              onClick={() => {
                if (!previewPlan) return;
                setSelectedPlanCode(previewPlan.code);
                setSignupStage("account");
              }}
              type="button"
            >
              {labels.signup.next}
            </button>
            <button
              className="text-center text-xs font-semibold text-on-surface-variant hover:text-on-surface"
              onClick={() => setSignupStage(opensAccountForm ? "account" : "reassure")}
              type="button"
            >
              {labels.signup.back}
            </button>
          </div>
        </section>
      );
    }

    // `Step 2` — the account form, carrying the chosen plan so `Step 3` (payment) is never a surprise.
    return (
      <section className={SIGNUP_STEP_CLASSES} id={panelId}>
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wide text-primary">
            {signupStepLabel(selectedPlan ? 2 : 1)}
          </p>
          <h1 className="font-headline font-extrabold text-3xl sm:text-4xl text-on-surface">
            {labels.signUpTitle}
          </h1>
        </div>

        <div className="space-y-4">
          {selectedPlan ? (
            <div className="space-y-3">
              <div className="rounded border border-outline-variant bg-surface-container px-4 py-4">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-on-surface-variant">
                  {labels.signup.selectedPlan}
                </span>
                <div className="mt-1 flex items-baseline justify-between gap-3">
                  <strong className="text-sm font-bold text-on-surface">{selectedPlan.name}</strong>
                  <strong className="font-headline text-lg font-bold text-on-surface">
                    {selectedPlan.price}
                  </strong>
                </div>
                <p className="mt-2 text-xs text-on-surface-variant">{labels.signup.reassure[1]}</p>
                <p className="mt-1 text-xs text-on-surface-variant">{labels.signup.reassure[0]}</p>
                <button
                  className="mt-3 text-xs font-bold text-primary hover:underline"
                  onClick={() => setSignupStage("planGrid")}
                  type="button"
                >
                  {labels.signup.changePlan}
                </button>
              </div>
            </div>
          ) : (
            <button
              className="text-xs font-semibold text-primary underline"
              onClick={() => setSignupStage("planGrid")}
              type="button"
            >
              {labels.signup.choosePlan}
            </button>
          )}

          <StatusAlert message={statusMessage} tone={statusTone} />

          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              void handleRegister();
            }}
          >
            <div className="space-y-1.5">
              <FloatingField
                autoComplete="email"
                id="register-email"
                label={labels.fieldEmail}
                onChange={(event) => setEmail(event.target.value)}
                required
                type="email"
                value={email}
              />
              {!emailLooksValid ? (
                <p className="text-[11px] leading-relaxed text-on-surface-variant">
                  {labels.emailStepHint}
                </p>
              ) : null}
            </div>

            {emailLooksValid ? (
              <>
                <div className="space-y-1.5">
                  <FloatingField
                    autoComplete="name"
                    id="display-name"
                    label={labels.fieldDisplayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                    required
                    value={displayName}
                  />
                </div>

                <div className="space-y-1.5">
                  <FloatingField
                    autoComplete="new-password"
                    id="register-password"
                    invalid={(Boolean(password) && !registerPasswordValid) || Boolean(passwordError)}
                    label={labels.fieldPassword}
                    onChange={(event) => {
                      setPassword(event.target.value);
                      if (passwordError) setPasswordError("");
                    }}
                    required
                    trailing={
                      <button
                        aria-pressed={showRegisterPassword}
                        className="rounded px-1.5 py-1 text-xs font-semibold text-on-surface-variant hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                        onClick={() => setShowRegisterPassword((value) => !value)}
                        type="button"
                      >
                        {showRegisterPassword ? labels.reset.hide : labels.reset.show}
                      </button>
                    }
                    type={showRegisterPassword ? "text" : "password"}
                    value={password}
                  />
                  {password ? (
                    <div className="space-y-1">
                      <div className="h-1.5 w-full rounded-full bg-surface-container-high overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${registerStrengthColor}`}
                          style={{ width: registerStrengthWidth }}
                        />
                      </div>
                      <p className="text-[11px] text-on-surface-variant">{registerStrengthLabel}</p>
                    </div>
                  ) : (
                    <p className="text-[11px] text-on-surface-variant">{labels.reset.strengthHint}</p>
                  )}
                  {(password && !registerPasswordValid) || passwordError ? (
                    <p className={FIELD_ERROR_CLASSES} role="alert">
                      {passwordError || labels.reset.strengthHint}
                    </p>
                  ) : null}
                </div>
              </>
            ) : null}

            <TurnstileWidget
              action="signup"
              onToken={setTurnstileToken}
              resetKey={turnstileResetKey}
            />

            <button
              className={PRIMARY_BUTTON_CLASSES}
              disabled={loading}
              type="submit"
            >
              {loading ? labels.creatingAccount : labels.registerContinue}
            </button>
          </form>

          <p className="pt-1 text-center text-xs text-on-surface-variant">
            {labels.haveAccount}{" "}
            <button
              className="font-bold text-primary hover:underline"
              onClick={() => setMode("login")}
              type="button"
            >
              {labels.signIn}
            </button>
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-6" id={panelId}>
      <div className="space-y-2">
        <h1 className="font-headline font-extrabold text-3xl sm:text-4xl text-on-surface">
          {labels.heading}
        </h1>
        {/* Netflix places the "get started with a new account" prompt directly under the title. */}
        <p className="text-sm text-on-surface-variant">
          {labels.newToArchive}{" "}
          <button
            className="font-semibold text-on-surface underline hover:text-primary"
            onClick={() => setMode("signup")}
            type="button"
          >
            {labels.createAccount}
          </button>
        </p>
      </div>

      <StatusAlert message={statusMessage} tone={statusTone} />

      {/* Netflix's enriched failure: the server's account-agnostic line up top, then the address that
          was tried and the two ways out — reset the password, or clear it and try again. */}
      {signInError ? (
        <div
          className="space-y-1.5 rounded-xl border border-error/40 bg-error/5 px-4 py-2.5 text-xs text-error"
          role="alert"
        >
          <div className="flex items-start gap-2">
            <span aria-hidden className="material-symbols-outlined text-base leading-none">
              error
            </span>
            <span className="leading-relaxed">{signInError.message}</span>
          </div>
          <p className="pl-6 leading-relaxed text-on-surface-variant">
            {labels.signInErrorAccount.replace("{email}", signInError.email)}
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pl-6">
            <button
              className="py-0.5 font-bold underline hover:text-error/80"
              onClick={() => setMode("reset")}
              type="button"
            >
              {labels.reset.title}
            </button>
            <button
              className="py-0.5 font-bold underline hover:text-error/80"
              onClick={() => setSignInError(null)}
              type="button"
            >
              {labels.signInRetry}
            </button>
          </div>
        </div>
      ) : null}

      {activeSession ? (
        <div className="flex items-center gap-3 p-4 rounded-xl bg-surface-container-low border border-primary/40">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-primary to-primary-container text-sm font-bold text-on-primary">
            {getUserInitials(activeSession.user.displayName)}
          </div>
          <div className="flex flex-col">
            <strong className="text-sm font-bold text-on-surface">{activeSession.user.displayName}</strong>
            <span className="text-[11px] text-on-surface-variant">
              {activeSession.user.email} · {activeSession.user.roles.join(", ")}
            </span>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <button
              className="px-3 py-1.5 rounded-lg bg-gradient-to-br from-primary to-primary-container text-on-primary text-xs font-bold hover:opacity-95 transition-opacity"
              onClick={() => router.replace(nextPath)}
              type="button"
            >
              {labels.continue}
            </button>
            <button
              className={SECONDARY_BUTTON_CLASSES.replace("w-full ", "px-3 py-1.5 w-auto ")}
              onClick={async () => {
                try {
                  await logoutSession();
                  setActiveSession(null);
                  setStatusTone("neutral");
                  setStatusMessage(labels.sessionCleared);
                  router.refresh();
                } catch {
                  setStatusTone("error");
                  setStatusMessage(labels.requestFailed);
                }
              }}
              type="button"
            >
              {labels.logout}
            </button>
          </div>
        </div>
      ) : null}

      <form
        className="space-y-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void handleLogin();
        }}
      >
        <div className="space-y-1.5">
          <FloatingField
            autoComplete="username"
            id="credential-email"
            inputMode="email"
            invalid={Boolean(emailError)}
            label={fieldEmailOrPhoneLabel}
            onChange={(event) => {
              setEmail(event.target.value);
              setEmailError("");
              setSignInError(null);
            }}
            required
            type="text"
            value={email}
          />
          {emailError ? (
            <p className={FIELD_ERROR_CLASSES} role="alert">
              {emailError}
            </p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <FloatingField
            autoComplete="current-password"
            id="credential-password"
            invalid={Boolean(passwordError)}
            label={labels.fieldPassword}
            onChange={(event) => {
              setPassword(event.target.value);
              setPasswordError("");
              setSignInError(null);
            }}
            trailing={
              <button
                aria-pressed={showSignInPassword}
                className="inline-flex min-h-11 items-center rounded px-2 text-xs font-semibold text-on-surface-variant hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                onClick={() => setShowSignInPassword((value) => !value)}
                type="button"
              >
                {showSignInPassword ? labels.reset.hide : labels.reset.show}
              </button>
            }
            type={showSignInPassword ? "text" : "password"}
            value={password}
          />
          {passwordError ? (
            <p className={FIELD_ERROR_CLASSES} role="alert">
              {passwordError}
            </p>
          ) : null}
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-on-surface-variant cursor-pointer select-none">
          <input
            checked={rememberMe}
            className="h-4 w-4 rounded border-outline-variant bg-surface-container accent-primary"
            id="credential-remember-me"
            onChange={(event) => setRememberMe(event.target.checked)}
            type="checkbox"
          />
          <span>{rememberMeLabel}</span>
        </label>

        <TurnstileWidget
          action="login"
          onToken={setTurnstileToken}
          resetKey={turnstileResetKey}
        />

        <button className={PRIMARY_BUTTON_CLASSES} disabled={loading} type="submit">
          {loading ? labels.signingIn : labels.loginContinue}
        </button>

        <div className="flex items-center gap-3 text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
          <span className="h-px flex-1 bg-outline-variant/35" />
          <span>{orDividerLabel}</span>
          <span className="h-px flex-1 bg-outline-variant/35" />
        </div>

        <button
          className={SECONDARY_BUTTON_CLASSES}
          disabled={loading}
          onClick={() => setMode("code")}
          type="button"
        >
          {labels.useSignInCode}
        </button>
      </form>

      <button
        className="text-sm font-semibold text-on-surface-variant underline hover:text-on-surface"
        onClick={() => setMode("reset")}
        type="button"
      >
        {labels.forgotPassword}
      </button>
    </section>
  );
}

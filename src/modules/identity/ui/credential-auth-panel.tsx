"use client";

import React from "react";
import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { CodeInput } from "@/src/modules/identity/ui/code-input";
import {
  ensureSession,
  getUserInitials,
  login,
  logoutSession,
  type SessionPayload,
} from "@/src/modules/identity/client/session-client";
import { resolveSafeNextPath } from "@/src/modules/identity/domain/auth-navigation";
import { PASSWORD_RESET_RESEND_COOLDOWN_SECONDS } from "@/src/modules/identity/domain/auth-config";
import { markSignInSting } from "@/src/modules/identity/ui/signin-sting";

type CredentialMode = "login" | "register" | "reset";
type ResetStep = "identify" | "verify" | "renew" | "done";

type ApiErrorShape = {
  error?: {
    message?: string;
  };
};

const INPUT_CLASSES =
  "w-full px-4 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/35 text-sm text-on-surface focus:outline-none focus:border-primary";
const PRIMARY_BUTTON_CLASSES =
  "w-full py-3 rounded-xl bg-gradient-to-br from-primary to-primary-container text-on-primary text-sm font-bold shadow-lg shadow-primary/20 hover:opacity-95 transition-opacity disabled:opacity-50";
const SECONDARY_BUTTON_CLASSES =
  "w-full py-2.5 rounded-xl bg-surface-container-high border border-outline-variant/35 text-xs font-bold text-on-surface hover:bg-surface-container-highest transition-colors disabled:opacity-50";
const TAB_CLASSES = "px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_POLICY = /^(?=.*[A-Za-z])(?=.*\d).{8,128}$/;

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

/** The localized copy the credential island needs, resolved server-side (`ADR-002`). */
export type CredentialAuthPanelLabels = {
  heading: string;
  lead: string;
  forgotPassword: string;
  orContinueWith: string;
  federatedUnavailable: string;
  federatedSoon: string;
  newToArchive: string;
  createAccount: string;
  requestFailed: string;
  tabAria: string;
  tabLogin: string;
  tabRegister: string;
  tabReset: string;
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
  fieldDisplayName: string;
  fieldPhoneOptional: string;
  fieldPassword: string;
  signingIn: string;
  loginContinue: string;
  creatingAccount: string;
  registerContinue: string;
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

/**
 * The form column of the ported `okhor-new` sign-in card (`lg:col-span-7 p-8 sm:p-10`) with the
 * app's real credential authentication underneath: login, registration, and a production-grade
 * three-screen password-reset wizard (email → code → new password → done). The wizard shows one
 * decision per screen, keeps account-enumeration-safe copy, never echoes a reset-token preview, and
 * never pre-fills the new password into the sign-in form.
 */
export function CredentialAuthPanel({
  initialPhoneNumber,
  panelId,
  labels,
}: {
  initialPhoneNumber?: string;
  panelId?: string;
  labels: CredentialAuthPanelLabels;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedNextPath = searchParams.get("next");
  const nextPath = useMemo(() => resolveSafeNextPath(requestedNextPath), [requestedNextPath]);

  const isProd = process.env.NODE_ENV === "production";
  const [mode, setModeRaw] = useState<CredentialMode>("login");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [password, setPassword] = useState("");
  const [statusMessage, setStatusMessage] = useState(labels.statusInitial);
  const [statusTone, setStatusTone] = useState<"neutral" | "success" | "error">("neutral");
  const [loading, setLoading] = useState(false);
  const [activeSession, setActiveSession] = useState<SessionPayload | null>(null);

  // Reset wizard.
  const [resetStep, setResetStep] = useState<ResetStep>("identify");
  const [resetCode, setResetCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [emailError, setEmailError] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(0);

  function setMode(mode: CredentialMode) {
    setModeRaw(mode);
    setResetStep("identify");
    setEmailError("");
    setStatusTone("neutral");
    setStatusMessage(mode === "reset" ? labels.reset.step1Lead : labels.statusInitial);
  }

  useEffect(() => {
    if (initialPhoneNumber) {
      setPhoneNumber(initialPhoneNumber);
    }
  }, [initialPhoneNumber]);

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
    let active = true;

    async function loadExistingSession() {
      try {
        const session = await ensureSession();

        if (!active) {
          return;
        }

        setActiveSession(session);
        setStatusTone("success");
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
  }, [nextPath, requestedNextPath, router, labels.sessionRestored, labels.sessionFound]);

  async function handleLogin() {
    setLoading(true);

    try {
      const result = await login(email, password);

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

      setStatusTone("success");
      setStatusMessage(labels.loginSuccess);
      markSignInSting();
      router.replace(nextPath);
      router.refresh();
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.loginFailed);
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister() {
    setLoading(true);

    try {
      await postJson(
        "/api/auth/register",
        {
          email,
          displayName,
          password,
          locale: "bn-BD",
          roles: ["learner"],
          phoneNumber: phoneNumber.trim() || undefined,
        },
        labels.requestFailed,
      );
      setStatusTone("success");
      setStatusMessage(labels.registerSuccess);
      markSignInSting();
      router.replace(`/auth/verify?next=${encodeURIComponent(nextPath)}`);
      router.refresh();
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.registerFailed);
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
      await postJson(
        "/api/auth/password-reset/confirm",
        { email, token: resetCode, newPassword },
        labels.reset.confirmFailed,
      );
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

  const statusToneClass =
    statusTone === "error"
      ? "text-error"
      : statusTone === "success"
        ? "text-primary"
        : "text-on-surface-variant";

  const tabs: { value: CredentialMode; label: string }[] = [
    { value: "login", label: labels.tabLogin },
    { value: "register", label: labels.tabRegister },
    { value: "reset", label: labels.tabReset },
  ];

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

  return (
    <section className="lg:col-span-7 p-8 sm:p-10 space-y-6" id={panelId}>
      <div>
        <h1 className="font-headline font-extrabold text-2xl sm:text-3xl text-on-surface">
          {labels.heading}
        </h1>
        <p className="text-xs text-on-surface-variant mt-1">{labels.lead}</p>
      </div>

      <div
        className="inline-flex gap-1 p-1 rounded-xl bg-surface-container-low border border-outline-variant/35"
        role="tablist"
        aria-label={labels.tabAria}
      >
        {tabs.map((tab) => (
          <button
            key={tab.value}
            aria-selected={mode === tab.value}
            className={`${TAB_CLASSES}${
              mode === tab.value
                ? " bg-surface-container-high text-on-surface"
                : " text-on-surface-variant hover:text-on-surface"
            }`}
            onClick={() => setMode(tab.value)}
            role="tab"
            type="button"
          >
            {tab.label}
          </button>
        ))}
      </div>

      {mode !== "reset" || resetStep !== "done" ? (
        <p
          className={`text-xs leading-relaxed ${statusToneClass}`}
          role={statusTone === "error" ? "alert" : "status"}
        >
          {statusMessage}
        </p>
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
                await logoutSession();
                setActiveSession(null);
                setStatusTone("neutral");
                setStatusMessage(labels.sessionCleared);
                router.refresh();
              }}
              type="button"
            >
              {labels.logout}
            </button>
          </div>
        </div>
      ) : null}

      {mode === "login" ? (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void handleLogin();
          }}
        >
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-on-surface-variant" htmlFor="credential-email">
              {labels.fieldEmail}
            </label>
            <input
              autoComplete="email"
              className={INPUT_CLASSES}
              id="credential-email"
              name="credential-email"
              onChange={(event) => setEmail(event.target.value)}
              required
              type="email"
              value={email}
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-on-surface-variant" htmlFor="credential-password">
                {labels.fieldPassword}
              </label>
              <button
                className="text-xs font-semibold text-primary hover:underline"
                onClick={() => setMode("reset")}
                type="button"
              >
                {labels.forgotPassword}
              </button>
            </div>
            <input
              autoComplete="current-password"
              className={INPUT_CLASSES}
              id="credential-password"
              name="credential-password"
              onChange={(event) => setPassword(event.target.value)}
              type="password"
              value={password}
            />
          </div>

          <button className={PRIMARY_BUTTON_CLASSES} disabled={loading} onClick={handleLogin} type="button">
            {loading ? labels.signingIn : labels.loginContinue}
          </button>

          <div className="relative py-1">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-outline-variant/25" />
            </div>
            <div className="relative flex justify-center text-[11px] uppercase tracking-widest">
              <span className="px-3 bg-surface-container text-outline">{labels.orContinueWith}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              aria-disabled="true"
              className={SECONDARY_BUTTON_CLASSES}
              disabled
              type="button"
            >
              Google · {labels.federatedSoon}
            </button>
            <button
              aria-disabled="true"
              className={SECONDARY_BUTTON_CLASSES}
              disabled
              type="button"
            >
              Apple · {labels.federatedSoon}
            </button>
          </div>

          <p className="text-center text-[11px] leading-relaxed text-on-surface-variant">
            {labels.federatedUnavailable}
          </p>

          <p className="text-center text-xs text-on-surface-variant">
            {labels.newToArchive}{" "}
            <button
              className="font-bold text-primary hover:underline"
              onClick={() => setMode("register")}
              type="button"
            >
              {labels.createAccount}
            </button>
          </p>
        </form>
      ) : null}

      {mode === "register" ? (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void handleRegister();
          }}
        >
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-on-surface-variant" htmlFor="register-email">
              {labels.fieldEmail}
            </label>
            <input
              autoComplete="email"
              className={INPUT_CLASSES}
              id="register-email"
              name="register-email"
              onChange={(event) => setEmail(event.target.value)}
              required
              type="email"
              value={email}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-on-surface-variant" htmlFor="display-name">
              {labels.fieldDisplayName}
            </label>
            <input
              className={INPUT_CLASSES}
              id="display-name"
              name="display-name"
              onChange={(event) => setDisplayName(event.target.value)}
              value={displayName}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-on-surface-variant" htmlFor="register-phone">
              {labels.fieldPhoneOptional}
            </label>
            <input
              autoComplete="tel"
              className={INPUT_CLASSES}
              id="register-phone"
              name="register-phone"
              onChange={(event) => setPhoneNumber(event.target.value)}
              value={phoneNumber}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-on-surface-variant" htmlFor="register-password">
              {labels.fieldPassword}
            </label>
            <input
              autoComplete="new-password"
              className={INPUT_CLASSES}
              id="register-password"
              name="register-password"
              onChange={(event) => setPassword(event.target.value)}
              type="password"
              value={password}
            />
          </div>

          <button className={PRIMARY_BUTTON_CLASSES} disabled={loading} onClick={handleRegister} type="button">
            {loading ? labels.creatingAccount : labels.registerContinue}
          </button>
        </form>
      ) : null}

      {mode === "reset" && resetStep === "identify" ? (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            handleResetIdentify();
          }}
        >
          <div>
            <h2 className="font-headline font-bold text-lg text-on-surface">{labels.reset.title}</h2>
            <p className="text-xs text-on-surface-variant mt-1">{labels.reset.step1Lead}</p>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-on-surface-variant" htmlFor="reset-email">
              {labels.fieldEmail}
            </label>
            <input
              autoComplete="email"
              className={INPUT_CLASSES}
              id="reset-email"
              name="reset-email"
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

          <button className={PRIMARY_BUTTON_CLASSES} disabled={loading} type="submit">
            {loading ? labels.reset.sending : labels.reset.sendCode}
          </button>
        </form>
      ) : null}

      {mode === "reset" && resetStep === "verify" ? (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            handleResetVerify();
          }}
        >
          <div>
            <h2 className="font-headline font-bold text-lg text-on-surface">{labels.reset.step2Title}</h2>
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
                setStatusMessage(labels.reset.step1Lead);
              }}
              type="button"
            >
              {labels.reset.changeEmail}
            </button>
          </div>

          <button
            className="text-xs font-semibold text-on-surface-variant hover:text-on-surface"
            onClick={() => setResetStep("identify")}
            type="button"
          >
            {labels.reset.back}
          </button>
        </form>
      ) : null}

      {mode === "reset" && resetStep === "renew" ? (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void handleResetConfirm();
          }}
        >
          <div>
            <h2 className="font-headline font-bold text-lg text-on-surface">{labels.reset.step3Title}</h2>
            <p className="text-xs text-on-surface-variant mt-1">{labels.reset.step3Lead}</p>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-on-surface-variant" htmlFor="new-password">
              {labels.reset.fieldNewPassword}
            </label>
            <input
              autoComplete="new-password"
              className={INPUT_CLASSES}
              id="new-password"
              name="new-password"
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
            <label className="text-xs font-semibold text-on-surface-variant" htmlFor="confirm-password">
              {labels.reset.fieldConfirmPassword}
            </label>
            <div className="flex items-center gap-2">
              <input
                autoComplete="new-password"
                className={INPUT_CLASSES}
                id="confirm-password"
                name="confirm-password"
                onChange={(event) => setConfirmPassword(event.target.value)}
                type={showPassword ? "text" : "password"}
                value={confirmPassword}
              />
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

          <button
            className="text-xs font-semibold text-on-surface-variant hover:text-on-surface"
            onClick={() => setResetStep("verify")}
            type="button"
          >
            {labels.reset.back}
          </button>
        </form>
      ) : null}

      {mode === "reset" && resetStep === "done" ? (
        <div className="space-y-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/15 text-primary">
            <span className="material-symbols-outlined">check</span>
          </div>
          <div>
            <h2 className="font-headline font-bold text-lg text-on-surface">{labels.reset.doneTitle}</h2>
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

"use client";

import React from "react";
import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import {
  ensureSession,
  getUserInitials,
  login,
  logoutSession,
  type SessionPayload,
} from "@/src/modules/identity/client/session-client";
import { resolveSafeNextPath } from "@/src/modules/identity/domain/auth-navigation";

type CredentialMode = "login" | "register" | "reset";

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

/** The localized copy the credential island needs, resolved server-side (`ADR-002`). */
export type CredentialAuthPanelLabels = {
  heading: string;
  lead: string;
  forgotPassword: string;
  rememberSession: string;
  orContinueWith: string;
  federatedUnavailable: string;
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
  resetIssued: string;
  resetSent: string;
  resetRequestFailed: string;
  passwordUpdated: string;
  resetConfirmFailed: string;
  sessionCleared: string;
  continue: string;
  logout: string;
  fieldEmail: string;
  fieldDisplayName: string;
  fieldPhoneOptional: string;
  fieldPassword: string;
  fieldResetCode: string;
  fieldNewPassword: string;
  signingIn: string;
  loginContinue: string;
  creatingAccount: string;
  registerContinue: string;
  sendingCode: string;
  sendResetCode: string;
  updatingPassword: string;
  confirmReset: string;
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

/**
 * The form column of the ported `okhor-new` sign-in card (`lg:col-span-7 p-8 sm:p-10`) with the
 * app's real credential authentication underneath: login, registration, and the reset-code flow the
 * `okhor-new` "Forgot Password?" control now drives. Phone/credential behavior is unchanged.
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
  const [mode, setMode] = useState<CredentialMode>("login");
  const [email, setEmail] = useState(initialPhoneNumber || (isProd ? "" : "member@example.com"));
  const [displayName, setDisplayName] = useState(isProd ? "" : "Ahsan Habib");
  const [phoneNumber, setPhoneNumber] = useState(isProd ? "" : "01712345678");
  const [password, setPassword] = useState(isProd ? "" : "Okkhor2026");
  const [rememberSession, setRememberSession] = useState(true);
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState(isProd ? "" : "Okkhor3030");
  const [statusMessage, setStatusMessage] = useState(labels.statusInitial);
  const [statusTone, setStatusTone] = useState<"neutral" | "success" | "error">("neutral");
  const [loading, setLoading] = useState(false);
  const [activeSession, setActiveSession] = useState<SessionPayload | null>(null);

  useEffect(() => {
    if (initialPhoneNumber) {
      setPhoneNumber(initialPhoneNumber);
    }
  }, [initialPhoneNumber]);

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

      setStatusTone("success");
      setStatusMessage(labels.loginSuccess);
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
      router.replace(nextPath);
      router.refresh();
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.registerFailed);
    } finally {
      setLoading(false);
    }
  }

  async function handleResetRequest() {
    setLoading(true);

    try {
      const payload = (await postJson(
        "/api/auth/password-reset/request",
        { email },
        labels.requestFailed,
      )) as {
        resetTokenPreview?: string;
        message?: string;
      };
      setResetToken(payload.resetTokenPreview || "");
      setStatusTone("success");
      setStatusMessage(payload.resetTokenPreview ? labels.resetIssued : labels.resetSent);
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.resetRequestFailed);
    } finally {
      setLoading(false);
    }
  }

  async function handleResetConfirm() {
    setLoading(true);

    try {
      await postJson(
        "/api/auth/password-reset/confirm",
        {
          token: resetToken,
          newPassword,
        },
        labels.requestFailed,
      );
      setStatusTone("success");
      setStatusMessage(labels.passwordUpdated);
      setMode("login");
      setPassword(newPassword);
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.resetConfirmFailed);
    } finally {
      setLoading(false);
    }
  }

  function handleFederatedUnavailable() {
    setStatusTone("neutral");
    setStatusMessage(labels.federatedUnavailable);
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

      <p className={`text-xs leading-relaxed ${statusToneClass}`} role={statusTone === "error" ? "alert" : "status"}>
        {statusMessage}
      </p>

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

          <label
            className="flex items-center gap-2.5 text-xs text-on-surface-variant cursor-pointer"
            htmlFor="remember-session"
          >
            <input
              checked={rememberSession}
              className="rounded accent-primary"
              id="remember-session"
              name="remember-session"
              onChange={(event) => setRememberSession(event.target.checked)}
              type="checkbox"
            />
            {labels.rememberSession}
          </label>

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
            <button className={SECONDARY_BUTTON_CLASSES} onClick={handleFederatedUnavailable} type="button">
              Google
            </button>
            <button className={SECONDARY_BUTTON_CLASSES} onClick={handleFederatedUnavailable} type="button">
              Apple
            </button>
          </div>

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
            <label className="text-xs font-semibold text-on-surface-variant" htmlFor="credential-password">
              {labels.fieldPassword}
            </label>
            <input
              autoComplete="new-password"
              className={INPUT_CLASSES}
              id="credential-password"
              name="credential-password"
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

      {mode === "reset" ? (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void handleResetConfirm();
          }}
        >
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
              required
              type="email"
              value={email}
            />
          </div>

          <button className={SECONDARY_BUTTON_CLASSES} disabled={loading} onClick={handleResetRequest} type="button">
            {loading ? labels.sendingCode : labels.sendResetCode}
          </button>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-on-surface-variant" htmlFor="reset-token">
              {labels.fieldResetCode}
            </label>
            <input
              className={INPUT_CLASSES}
              id="reset-token"
              name="reset-token"
              onChange={(event) => setResetToken(event.target.value)}
              value={resetToken}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-on-surface-variant" htmlFor="new-password">
              {labels.fieldNewPassword}
            </label>
            <input
              autoComplete="new-password"
              className={INPUT_CLASSES}
              id="new-password"
              name="new-password"
              onChange={(event) => setNewPassword(event.target.value)}
              type="password"
              value={newPassword}
            />
          </div>

          <button
            className={PRIMARY_BUTTON_CLASSES}
            disabled={loading || !resetToken}
            onClick={handleResetConfirm}
            type="button"
          >
            {loading ? labels.updatingPassword : labels.confirmReset}
          </button>
        </form>
      ) : null}
    </section>
  );
}

"use client";

import React from "react";
import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { ensureSession, getUserInitials, logoutSession, type SessionPayload } from "@/src/modules/identity/client/session-client";
import { resolveSafeNextPath } from "@/src/modules/identity/domain/auth-navigation";

type CredentialMode = "login" | "register" | "reset";

type ApiErrorShape = {
  error?: {
    message?: string;
  };
};

/** The localized copy the credential island needs, resolved server-side (`ADR-002`). */
export type CredentialAuthPanelLabels = {
  requestFailed: string;
  eyebrow: string;
  title: string;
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
  fieldPhone: string;
  fieldDisplayName: string;
  fieldEmailOptional: string;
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
  const [phoneNumber, setPhoneNumber] = useState(initialPhoneNumber || (isProd ? "" : "01712345678"));
  const [displayName, setDisplayName] = useState(isProd ? "" : "Ahsan Habib");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState(isProd ? "" : "Okkhor2026");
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
      await postJson("/api/auth/login", { phoneNumber, password }, labels.requestFailed);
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
          phoneNumber,
          displayName,
          password,
          locale: "bn-BD",
          roles: ["learner"],
          email: email.trim(),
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
        { phoneNumber },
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

  return (
    <section className="credential-panel" id={panelId}>
      <div className="credential-panel__header">
        <div>
          <p className="eyebrow eyebrow--blue">{labels.eyebrow}</p>
          <h2>{labels.title}</h2>
        </div>
        <div className="tab-row" role="tablist" aria-label={labels.tabAria}>
          <button
            className={`tab-row__tab${mode === "login" ? " tab-row__tab--active" : ""}`}
            onClick={() => setMode("login")}
            role="tab"
            type="button"
          >
            {labels.tabLogin}
          </button>
          <button
            className={`tab-row__tab${mode === "register" ? " tab-row__tab--active" : ""}`}
            onClick={() => setMode("register")}
            role="tab"
            type="button"
          >
            {labels.tabRegister}
          </button>
          <button
            className={`tab-row__tab${mode === "reset" ? " tab-row__tab--active" : ""}`}
            onClick={() => setMode("reset")}
            role="tab"
            type="button"
          >
            {labels.tabReset}
          </button>
        </div>
      </div>

      <p className={`auth-status auth-status--${statusTone}`} role={statusTone === "error" ? "alert" : "status"}>
        {statusMessage}
      </p>

      {activeSession ? (
        <div className="auth-proof-card auth-proof-card--success">
          <div className="avatar-chip">{getUserInitials(activeSession.user.displayName)}</div>
          <div>
            <strong>{activeSession.user.displayName}</strong>
            <span>
              {activeSession.user.phoneNumber} · {activeSession.user.roles.join(", ")}
            </span>
          </div>
          <div className="session-banner__actions">
            <button className="button button--primary button--small" onClick={() => router.replace(nextPath)} type="button">
              {labels.continue}
            </button>
            <button
              className="button button--ghost button--small"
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

      <div className="field-grid">
        <label className="field">
          <span>{labels.fieldPhone}</span>
          <input name="credential-phone" onChange={(event) => setPhoneNumber(event.target.value)} value={phoneNumber} />
        </label>

        {mode === "register" ? (
          <label className="field">
            <span>{labels.fieldDisplayName}</span>
            <input name="display-name" onChange={(event) => setDisplayName(event.target.value)} value={displayName} />
          </label>
        ) : null}

        {mode === "register" ? (
          <label className="field">
            <span>{labels.fieldEmailOptional}</span>
            <input
              name="register-email"
              onChange={(event) => setEmail(event.target.value)}
              placeholder="member@example.com"
              type="email"
              value={email}
            />
          </label>
        ) : null}

        {mode !== "reset" ? (
          <label className="field">
            <span>{labels.fieldPassword}</span>
            <input
              name="credential-password"
              onChange={(event) => setPassword(event.target.value)}
              type="password"
              value={password}
            />
          </label>
        ) : null}

        {mode === "reset" ? (
          <>
            <label className="field">
              <span>{labels.fieldResetCode}</span>
              <input name="reset-token" onChange={(event) => setResetToken(event.target.value)} value={resetToken} />
            </label>
            <label className="field">
              <span>{labels.fieldNewPassword}</span>
              <input
                name="new-password"
                onChange={(event) => setNewPassword(event.target.value)}
                type="password"
                value={newPassword}
              />
            </label>
          </>
        ) : null}
      </div>

      <div className="hero-actions hero-actions--stackable">
        {mode === "login" ? (
          <button className="button button--primary button--large" disabled={loading} onClick={handleLogin} type="button">
            {loading ? labels.signingIn : labels.loginContinue}
          </button>
        ) : null}

        {mode === "register" ? (
          <button className="button button--primary button--large" disabled={loading} onClick={handleRegister} type="button">
            {loading ? labels.creatingAccount : labels.registerContinue}
          </button>
        ) : null}

        {mode === "reset" ? (
          <>
            <button
              className="button button--ghost button--large"
              disabled={loading}
              onClick={handleResetRequest}
              type="button"
            >
              {loading ? labels.sendingCode : labels.sendResetCode}
            </button>
            <button
              className="button button--primary button--large"
              disabled={loading || !resetToken}
              onClick={handleResetConfirm}
              type="button"
            >
              {loading ? labels.updatingPassword : labels.confirmReset}
            </button>
          </>
        ) : null}
      </div>
    </section>
  );
}

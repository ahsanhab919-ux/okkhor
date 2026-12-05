"use client";

import { useRouter } from "next/navigation";
import React, { useState } from "react";

import type { ActiveSessionSummary } from "@/src/modules/identity/domain/auth-types";

type StatusTone = "neutral" | "success" | "error";

/** The localized copy the security workbench island needs, resolved server-side (`ADR-002`). */
export type SecurityWorkbenchLabels = {
  statusIntro: string;
  sessionSignedOut: string;
  sessionSignOutFailed: string;
  passwordMismatch: string;
  passwordChangeFailed: string;
  passwordChanged: string;
  activeSessions: string;
  started: string;
  expires: string;
  lastSeen: string;
  thisDevice: string;
  signOut: string;
  changePasswordTitle: string;
  fieldCurrentPassword: string;
  fieldNewPassword: string;
  fieldConfirmPassword: string;
  passwordHint: string;
  working: string;
  changePassword: string;
};

/** English fallbacks, so a surface that has not threaded labels through still renders copy. */
const DEFAULT_LABELS: SecurityWorkbenchLabels = {
  statusIntro: "Review the devices signed in to your account, then change your password if you need to.",
  sessionSignedOut: "That session has been signed out.",
  sessionSignOutFailed: "Could not sign that session out.",
  passwordMismatch: "The new passwords do not match.",
  passwordChangeFailed: "Could not change your password.",
  passwordChanged: "Your password has been changed. Other devices have been signed out.",
  activeSessions: "Active sessions",
  started: "Started {date}",
  expires: "Expires {date}",
  lastSeen: "Last seen {date}",
  thisDevice: "This device",
  signOut: "Sign out",
  changePasswordTitle: "Change password",
  fieldCurrentPassword: "Current password",
  fieldNewPassword: "New password",
  fieldConfirmPassword: "Confirm new password",
  passwordHint:
    "At least 8 characters, including a letter and a number. Common or breached passwords are rejected. Changing your password signs out every other session.",
  working: "Working...",
  changePassword: "Change password",
};

function formatDay(iso: string) {
  return iso.slice(0, 10);
}

/**
 * The `/settings/security` island, aligned to the Stitch "Security Settings" screen. It lists the
 * member's active sessions (each adorn by its start and expiry day, the one in use marked "This
 * device") and offers a change-password form. Sign-out calls `DELETE /api/auth/sessions/[id]`;
 * changing the password calls `PATCH /api/auth/password`, which also signs out the other sessions.
 * Both refresh the server page afterwards (`security-settings-slice.md` §6, §8).
 */
export function SecurityWorkbench({
  sessions,
  labels = DEFAULT_LABELS,
}: {
  sessions: ActiveSessionSummary[];
  /** The localized workbench copy, resolved server-side. */
  labels?: SecurityWorkbenchLabels;
}) {
  const router = useRouter();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [statusTone, setStatusTone] = useState<StatusTone>("neutral");
  const [statusMessage, setStatusMessage] = useState(labels.statusIntro);

  async function handleRevoke(sessionId: string) {
    setBusy(true);

    try {
      const response = await fetch(`/api/auth/sessions/${sessionId}`, {
        method: "DELETE",
        credentials: "include",
      });

      if (!response.ok) {
        const payload = (await response.json()) as { error?: { message?: string } };
        throw new Error(payload.error?.message || labels.sessionSignOutFailed);
      }

      setStatusTone("success");
      setStatusMessage(labels.sessionSignedOut);
      router.refresh();
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.sessionSignOutFailed);
    } finally {
      setBusy(false);
    }
  }

  async function handleChangePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (newPassword !== confirmPassword) {
      setStatusTone("error");
      setStatusMessage(labels.passwordMismatch);
      return;
    }

    setBusy(true);

    try {
      const response = await fetch("/api/auth/password", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ currentPassword, newPassword }),
      });

      if (!response.ok) {
        const payload = (await response.json()) as { error?: { message?: string } };
        throw new Error(payload.error?.message || labels.passwordChangeFailed);
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setStatusTone("success");
      setStatusMessage(labels.passwordChanged);
      router.refresh();
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.passwordChangeFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="settings-workbench">
      <section className="settings-section">
        <h3 className="settings-section__title">{labels.activeSessions}</h3>
        <div className="settings-card">
          <ul className="session-list">
            {sessions.map((session) => (
              <li className="session-row" key={session.id}>
                <div className="session-row__text">
                  <strong>{labels.started.replace("{date}", formatDay(session.createdAt))}</strong>
                  <span>{labels.expires.replace("{date}", formatDay(session.expiresAt))}</span>
                  {session.lastSeenAt ? (
                    <span>{labels.lastSeen.replace("{date}", formatDay(session.lastSeenAt))}</span>
                  ) : null}
                </div>
                {session.isCurrent ? (
                  <span className="chip chip--accent">{labels.thisDevice}</span>
                ) : (
                  <button
                    className="button button--ghost"
                    disabled={busy}
                    onClick={() => handleRevoke(session.id)}
                    type="button"
                  >
                    {labels.signOut}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="settings-section">
        <h3 className="settings-section__title">{labels.changePasswordTitle}</h3>
        <form className="settings-card" onSubmit={handleChangePassword}>
          <div className="field-grid">
            <label className="field">
              <span>{labels.fieldCurrentPassword}</span>
              <input
                autoComplete="current-password"
                name="current-password"
                onChange={(event) => setCurrentPassword(event.target.value)}
                type="password"
                value={currentPassword}
              />
            </label>
            <label className="field">
              <span>{labels.fieldNewPassword}</span>
              <input
                autoComplete="new-password"
                name="new-password"
                onChange={(event) => setNewPassword(event.target.value)}
                type="password"
                value={newPassword}
              />
            </label>
            <label className="field">
              <span>{labels.fieldConfirmPassword}</span>
              <input
                autoComplete="new-password"
                name="confirm-password"
                onChange={(event) => setConfirmPassword(event.target.value)}
                type="password"
                value={confirmPassword}
              />
            </label>
          </div>
          <p className="settings-hint">{labels.passwordHint}</p>
          <div className="settings-actions">
            <button className="button button--primary" disabled={busy} type="submit">
              {busy ? labels.working : labels.changePassword}
            </button>
          </div>
        </form>
      </section>

      <p
        className={`auth-status auth-status--${statusTone}`}
        role={statusTone === "error" ? "alert" : "status"}
      >
        {statusMessage}
      </p>
    </div>
  );
}

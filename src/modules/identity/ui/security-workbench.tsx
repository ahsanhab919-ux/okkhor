"use client";

import { useRouter } from "next/navigation";
import React, { useState } from "react";

import type { ActiveSessionSummary } from "@/src/modules/identity/domain/auth-types";

type StatusTone = "neutral" | "success" | "error";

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
export function SecurityWorkbench({ sessions }: { sessions: ActiveSessionSummary[] }) {
  const router = useRouter();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [statusTone, setStatusTone] = useState<StatusTone>("neutral");
  const [statusMessage, setStatusMessage] = useState(
    "Review the devices signed in to your account, then change your password if you need to.",
  );

  async function handleRevoke(sessionId: string) {
    setBusy(true);

    try {
      const response = await fetch(`/api/auth/sessions/${sessionId}`, {
        method: "DELETE",
        credentials: "include",
      });

      if (!response.ok) {
        const payload = (await response.json()) as { error?: { message?: string } };
        throw new Error(payload.error?.message || "Could not sign that session out.");
      }

      setStatusTone("success");
      setStatusMessage("That session has been signed out.");
      router.refresh();
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : "Could not sign that session out.");
    } finally {
      setBusy(false);
    }
  }

  async function handleChangePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (newPassword !== confirmPassword) {
      setStatusTone("error");
      setStatusMessage("The new passwords do not match.");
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
        throw new Error(payload.error?.message || "Could not change your password.");
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setStatusTone("success");
      setStatusMessage("Your password has been changed. Other devices have been signed out.");
      router.refresh();
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : "Could not change your password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="settings-workbench">
      <section className="settings-section">
        <h3 className="settings-section__title">Active sessions</h3>
        <div className="settings-card">
          <ul className="session-list">
            {sessions.map((session) => (
              <li className="session-row" key={session.id}>
                <div className="session-row__text">
                  <strong>Started {formatDay(session.createdAt)}</strong>
                  <span>Expires {formatDay(session.expiresAt)}</span>
                </div>
                {session.isCurrent ? (
                  <span className="chip chip--accent">This device</span>
                ) : (
                  <button
                    className="button button--ghost"
                    disabled={busy}
                    onClick={() => handleRevoke(session.id)}
                    type="button"
                  >
                    Sign out
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="settings-section">
        <h3 className="settings-section__title">Change password</h3>
        <form className="settings-card" onSubmit={handleChangePassword}>
          <div className="field-grid">
            <label className="field">
              <span>Current password</span>
              <input
                autoComplete="current-password"
                name="current-password"
                onChange={(event) => setCurrentPassword(event.target.value)}
                type="password"
                value={currentPassword}
              />
            </label>
            <label className="field">
              <span>New password</span>
              <input
                autoComplete="new-password"
                name="new-password"
                onChange={(event) => setNewPassword(event.target.value)}
                type="password"
                value={newPassword}
              />
            </label>
            <label className="field">
              <span>Confirm new password</span>
              <input
                autoComplete="new-password"
                name="confirm-password"
                onChange={(event) => setConfirmPassword(event.target.value)}
                type="password"
                value={confirmPassword}
              />
            </label>
          </div>
          <p className="settings-hint">
            At least 8 characters, including a letter and a number. Changing your password signs out every
            other session.
          </p>
          <div className="settings-actions">
            <button className="button button--primary" disabled={busy} type="submit">
              {busy ? "Working..." : "Change password"}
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

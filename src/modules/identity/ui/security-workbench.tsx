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

  const statusToneClass =
    statusTone === "error"
      ? "text-error"
      : statusTone === "success"
        ? "text-success"
        : "text-on-surface-variant";

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h3 className="font-headline text-base font-bold text-on-surface">
          {labels.activeSessions}
        </h3>
        <div className="rounded-2xl border border-outline-variant/40 bg-surface-container p-6">
          <ul className="divide-y divide-outline-variant/25">
            {sessions.map((session) => (
              <li
                className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                key={session.id}
              >
                <div className="flex flex-col gap-0.5 text-xs text-on-surface-variant">
                  <strong className="text-sm font-bold text-on-surface">
                    {labels.started.replace("{date}", formatDay(session.createdAt))}
                  </strong>
                  <span>{labels.expires.replace("{date}", formatDay(session.expiresAt))}</span>
                  {session.lastSeenAt ? (
                    <span>{labels.lastSeen.replace("{date}", formatDay(session.lastSeenAt))}</span>
                  ) : null}
                </div>
                {session.isCurrent ? (
                  <span className="rounded-full bg-primary/15 px-3 py-1 text-xs font-bold text-primary">
                    {labels.thisDevice}
                  </span>
                ) : (
                  <button
                    className="rounded-xl border border-outline-variant/40 bg-surface-container-high px-3.5 py-1.5 text-xs font-semibold text-on-surface transition-colors hover:bg-surface-container-highest disabled:opacity-45"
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

      <section className="space-y-3">
        <h3 className="font-headline text-base font-bold text-on-surface">
          {labels.changePasswordTitle}
        </h3>
        <form
          className="space-y-4 rounded-2xl border border-outline-variant/40 bg-surface-container p-6"
          onSubmit={handleChangePassword}
        >
          <div className="space-y-4">
            <label className="block space-y-1.5 text-xs font-semibold text-on-surface-variant">
              <span>{labels.fieldCurrentPassword}</span>
              <input
                autoComplete="current-password"
                className="w-full rounded-xl border border-outline-variant/50 bg-surface-container-low px-3.5 py-2.5 text-sm text-on-surface transition-colors focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
                name="current-password"
                onChange={(event) => setCurrentPassword(event.target.value)}
                type="password"
                value={currentPassword}
              />
            </label>
            <label className="block space-y-1.5 text-xs font-semibold text-on-surface-variant">
              <span>{labels.fieldNewPassword}</span>
              <input
                autoComplete="new-password"
                className="w-full rounded-xl border border-outline-variant/50 bg-surface-container-low px-3.5 py-2.5 text-sm text-on-surface transition-colors focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
                name="new-password"
                onChange={(event) => setNewPassword(event.target.value)}
                type="password"
                value={newPassword}
              />
            </label>
            <label className="block space-y-1.5 text-xs font-semibold text-on-surface-variant">
              <span>{labels.fieldConfirmPassword}</span>
              <input
                autoComplete="new-password"
                className="w-full rounded-xl border border-outline-variant/50 bg-surface-container-low px-3.5 py-2.5 text-sm text-on-surface transition-colors focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
                name="confirm-password"
                onChange={(event) => setConfirmPassword(event.target.value)}
                type="password"
                value={confirmPassword}
              />
            </label>
          </div>
          <p className="text-xs text-on-surface-variant">{labels.passwordHint}</p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary transition-opacity hover:opacity-95 disabled:opacity-45"
              disabled={busy}
              type="submit"
            >
              {busy ? labels.working : labels.changePassword}
            </button>
          </div>
        </form>
      </section>

      <p
        className={`text-xs font-semibold ${statusToneClass}`}
        role={statusTone === "error" ? "alert" : "status"}
      >
        {statusMessage}
      </p>
    </div>
  );
}

"use client";

import React, { useState } from "react";

type StatusTone = "neutral" | "success" | "error";

/** The localized copy the account-email island needs, resolved server-side (`ADR-002`). */
export type EmailSettingsFormLabels = {
  statusSet: string;
  statusUnset: string;
  errorUpdate: string;
  saved: string;
  cleared: string;
  fieldEmail: string;
  saving: string;
  save: string;
};

/**
 * The owner-only account-email island on `/profile`. It is a tiny `"use client"` leaf: local state
 * plus one `PATCH /api/auth/profile` call. The email is a secondary recovery contact, so an empty
 * value clears it (`password-reset-delivery-slice.md` §8).
 */
export function EmailSettingsForm({
  initialEmail,
  labels,
}: {
  initialEmail?: string;
  labels: EmailSettingsFormLabels;
}) {
  const [email, setEmail] = useState(initialEmail ?? "");
  const [saving, setSaving] = useState(false);
  const [statusTone, setStatusTone] = useState<StatusTone>("neutral");
  const [statusMessage, setStatusMessage] = useState(initialEmail ? labels.statusSet : labels.statusUnset);

  async function handleSave() {
    setSaving(true);

    try {
      const response = await fetch("/api/auth/profile", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify({ email }),
      });

      const payload = (await response.json()) as {
        error?: { message?: string };
        user?: { email?: string };
      };

      if (!response.ok) {
        throw new Error(payload.error?.message || labels.errorUpdate);
      }

      const savedEmail = payload.user?.email ?? "";
      setEmail(savedEmail);
      setStatusTone("success");
      setStatusMessage(savedEmail ? labels.saved : labels.cleared);
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.errorUpdate);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="credential-panel">
      <div className="field-grid">
        <label className="field">
          <span>{labels.fieldEmail}</span>
          <input
            name="account-email"
            onChange={(event) => setEmail(event.target.value)}
            placeholder="member@example.com"
            type="email"
            value={email}
          />
        </label>
      </div>

      <p className={`auth-status auth-status--${statusTone}`} role={statusTone === "error" ? "alert" : "status"}>
        {statusMessage}
      </p>

      <div className="hero-actions hero-actions--stackable">
        <button className="button button--primary" disabled={saving} onClick={handleSave} type="button">
          {saving ? labels.saving : labels.save}
        </button>
      </div>
    </div>
  );
}

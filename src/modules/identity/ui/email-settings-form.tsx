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
      setStatusMessage(labels.saved);
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.errorUpdate);
    } finally {
      setSaving(false);
    }
  }

  const statusToneClass =
    statusTone === "error"
      ? "text-error"
      : statusTone === "success"
        ? "text-success"
        : "text-on-surface-variant";

  return (
    <div className="space-y-4 rounded-2xl border border-outline-variant/40 bg-surface-container p-6">
      <div className="space-y-4">
        <label className="block space-y-1.5 text-xs font-semibold text-on-surface-variant">
          <span>{labels.fieldEmail}</span>
          <input
            className="w-full rounded-xl border border-outline-variant/50 bg-surface-container-low px-3.5 py-2.5 text-sm text-on-surface transition-colors focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
            name="account-email"
            onChange={(event) => setEmail(event.target.value)}
            placeholder="member@example.com"
            type="email"
            value={email}
          />
        </label>
      </div>

      <p
        className={`text-xs font-semibold ${statusToneClass}`}
        role={statusTone === "error" ? "alert" : "status"}
      >
        {statusMessage}
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <button
          className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary transition-opacity hover:opacity-95 disabled:opacity-45"
          disabled={saving}
          onClick={handleSave}
          type="button"
        >
          {saving ? labels.saving : labels.save}
        </button>
      </div>
    </div>
  );
}

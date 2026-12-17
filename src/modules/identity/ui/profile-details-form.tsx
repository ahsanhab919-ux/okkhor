"use client";

import { useRouter } from "next/navigation";
import React, { useState } from "react";

type StatusTone = "neutral" | "success" | "error";

/** The localized copy the profile-details editor needs, resolved server-side (`ADR-002`). */
export type ProfileDetailsFormLabels = {
  displayName: string;
  bio: string;
  save: string;
  saving: string;
  saved: string;
  saveFailed: string;
  /** Explains why Save is disabled while the form still matches what the server rendered. */
  unchangedHint: string;
};

const BIO_MAX_LENGTH = 280;

/**
 * The owner-only "Profile details" editor on `/account/profile`. A tiny `"use client"` leaf: local
 * state plus one `PATCH /api/auth/profile` call carrying the display name and the bio, then
 * `router.refresh()` so the hero re-renders with the saved values. An empty bio clears it
 * (`WP4 §6`). Email and phone are deliberately absent — they live on `/account/security` (`WP4 §6`).
 */
export function ProfileDetailsForm({
  initialDisplayName,
  initialBio,
  labels,
}: {
  initialDisplayName: string;
  initialBio: string;
  labels: ProfileDetailsFormLabels;
}) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState(initialDisplayName);
  const [bio, setBio] = useState(initialBio);
  const [saving, setSaving] = useState(false);
  const [statusTone, setStatusTone] = useState<StatusTone>("neutral");
  const [statusMessage, setStatusMessage] = useState("");

  const unchanged = displayName.trim() === initialDisplayName.trim() && bio.trim() === initialBio.trim();

  async function handleSave() {
    setSaving(true);

    try {
      const response = await fetch("/api/auth/profile", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify({ displayName, bio }),
      });

      const payload = (await response.json()) as { error?: { message?: string } };

      if (!response.ok) {
        throw new Error(payload.error?.message || labels.saveFailed);
      }

      setStatusTone("success");
      setStatusMessage(labels.saved);
      router.refresh();
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.saveFailed);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="credential-panel">
      <div className="field-grid">
        <label className="field">
          <span>{labels.displayName}</span>
          <input
            maxLength={120}
            name="displayName"
            onChange={(event) => setDisplayName(event.target.value)}
            type="text"
            value={displayName}
          />
        </label>

        <label className="field">
          <span>
            {labels.bio} ({bio.length}/{BIO_MAX_LENGTH})
          </span>
          <textarea
            maxLength={BIO_MAX_LENGTH}
            name="bio"
            onChange={(event) => setBio(event.target.value)}
            rows={3}
            value={bio}
          />
        </label>
      </div>

      {unchanged && !saving ? <p className="settings-hint">{labels.unchangedHint}</p> : null}

      <p className={`auth-status auth-status--${statusTone}`} role={statusTone === "error" ? "alert" : "status"}>
        {statusMessage}
      </p>

      <div className="hero-actions hero-actions--stackable">
        <button
          className="button button--primary"
          disabled={saving || unchanged}
          onClick={handleSave}
          type="button"
        >
          {saving ? labels.saving : labels.save}
        </button>
      </div>
    </div>
  );
}

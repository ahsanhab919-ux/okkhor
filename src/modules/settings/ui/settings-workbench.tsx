"use client";

import React, { useState } from "react";

import type { ArchiveTheme, MemberPreferences } from "@/src/modules/settings/domain/settings-types";

type StatusTone = "neutral" | "success" | "error";

const THEME_OPTIONS: { value: ArchiveTheme; label: string }[] = [
  { value: "dark", label: "Dark" },
  { value: "light", label: "Light" },
  { value: "system", label: "System" },
];

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="settings-toggle-row">
      <div className="settings-toggle-row__text">
        <strong>{label}</strong>
        <span>{description}</span>
      </div>
      <button
        aria-checked={checked}
        aria-label={label}
        className={`settings-switch${checked ? " settings-switch--on" : ""}`}
        onClick={() => onChange(!checked)}
        role="switch"
        type="button"
      >
        <span aria-hidden="true" className="settings-switch__knob" />
      </button>
    </div>
  );
}

/**
 * The `/settings` island, aligned to the Stitch "Member Settings" screen. It is a `"use client"`
 * leaf holding the four sections' local state: Account (display name + email, saved through
 * identity's `PATCH /api/auth/profile`) and Appearance / Notifications / Accessibility (saved
 * through this module's `PATCH /api/settings`). Save writes both; Discard resets to the props the
 * server rendered (`settings-slice.md` §7, §8).
 */
export function SettingsWorkbench({
  initialDisplayName,
  initialEmail,
  initialPreferences,
}: {
  initialDisplayName: string;
  initialEmail?: string;
  initialPreferences: MemberPreferences;
}) {
  const [displayName, setDisplayName] = useState(initialDisplayName);
  const [email, setEmail] = useState(initialEmail ?? "");
  const [theme, setTheme] = useState<ArchiveTheme>(initialPreferences.theme);
  const [fontScale, setFontScale] = useState(initialPreferences.fontScale);
  const [emailDispatch, setEmailDispatch] = useState(initialPreferences.emailDispatch);
  const [systemPush, setSystemPush] = useState(initialPreferences.systemPush);
  const [weeklyRoundups, setWeeklyRoundups] = useState(initialPreferences.weeklyRoundups);
  const [screenReaderOptimized, setScreenReaderOptimized] = useState(initialPreferences.screenReaderOptimized);
  const [saving, setSaving] = useState(false);
  const [statusTone, setStatusTone] = useState<StatusTone>("neutral");
  const [statusMessage, setStatusMessage] = useState(
    "Update your account details and archive preferences, then save.",
  );

  function handleDiscard() {
    setDisplayName(initialDisplayName);
    setEmail(initialEmail ?? "");
    setTheme(initialPreferences.theme);
    setFontScale(initialPreferences.fontScale);
    setEmailDispatch(initialPreferences.emailDispatch);
    setSystemPush(initialPreferences.systemPush);
    setWeeklyRoundups(initialPreferences.weeklyRoundups);
    setScreenReaderOptimized(initialPreferences.screenReaderOptimized);
    setStatusTone("neutral");
    setStatusMessage("Changes discarded.");
  }

  async function handleSave() {
    setSaving(true);

    try {
      const [profileResponse, preferencesResponse] = await Promise.all([
        fetch("/api/auth/profile", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ displayName, email }),
        }),
        fetch("/api/settings", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            theme,
            fontScale,
            emailDispatch,
            systemPush,
            weeklyRoundups,
            screenReaderOptimized,
          }),
        }),
      ]);

      if (!profileResponse.ok) {
        const payload = (await profileResponse.json()) as { error?: { message?: string } };
        throw new Error(payload.error?.message || "Could not update your account details.");
      }

      if (!preferencesResponse.ok) {
        const payload = (await preferencesResponse.json()) as { error?: { message?: string } };
        throw new Error(payload.error?.message || "Could not update your preferences.");
      }

      setStatusTone("success");
      setStatusMessage("Archive settings saved.");
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : "Could not save your settings.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="settings-workbench">
      <div className="settings-section">
        <div className="settings-card">
          <div className="field-grid">
            <label className="field">
              <span>Full name</span>
              <input
                name="settings-display-name"
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder="Your name"
                type="text"
                value={displayName}
              />
            </label>
            <label className="field">
              <span>Email address</span>
              <input
                name="settings-email"
                onChange={(event) => setEmail(event.target.value)}
                placeholder="member@example.com"
                type="email"
                value={email}
              />
            </label>
          </div>
          <p className="settings-hint">
            Your email is only used to send your password-reset code and, when Email Dispatch is on, your
            archive digests. It is never shown on your public profile.
          </p>
        </div>
      </div>

      <div className="settings-grid">
        <section className="settings-section">
          <h3 className="settings-section__title">Appearance</h3>
          <div className="settings-card">
            <div className="settings-field">
              <span className="settings-field__label">Archive theme</span>
              <div className="settings-theme-grid">
                {THEME_OPTIONS.map((option) => (
                  <button
                    aria-pressed={theme === option.value}
                    className={`settings-theme-option${
                      theme === option.value ? " settings-theme-option--active" : ""
                    }`}
                    key={option.value}
                    onClick={() => setTheme(option.value)}
                    type="button"
                  >
                    <span
                      aria-hidden="true"
                      className={`settings-theme-swatch settings-theme-swatch--${option.value}`}
                    />
                    <span>{option.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <label className="settings-field">
              <span className="settings-field__head">
                <span className="settings-field__label">Font size</span>
                <span className="settings-field__value">{fontScale}px</span>
              </span>
              <input
                max={24}
                min={12}
                onChange={(event) => setFontScale(Number(event.target.value))}
                step={1}
                type="range"
                value={fontScale}
              />
              <span className="settings-field__hints">
                <span>Compact</span>
                <span>Spacious</span>
              </span>
            </label>
          </div>
        </section>

        <section className="settings-section">
          <h3 className="settings-section__title">Notifications</h3>
          <div className="settings-card">
            <ToggleRow
              checked={emailDispatch}
              description="Activity reports & archive digests"
              label="Email dispatch"
              onChange={setEmailDispatch}
            />
            <ToggleRow
              checked={systemPush}
              description="Real-time alerts in your dashboard"
              label="System push"
              onChange={setSystemPush}
            />
            <ToggleRow
              checked={weeklyRoundups}
              description="Curated knowledge from the community"
              label="Weekly roundups"
              onChange={setWeeklyRoundups}
            />
          </div>
        </section>
      </div>

      <section className="settings-section">
        <h3 className="settings-section__title">Accessibility</h3>
        <div className="settings-card">
          <ToggleRow
            checked={screenReaderOptimized}
            description="Enhance ARIA labels and semantic structure for screen readers and assistive technologies."
            label="Screen reader optimization"
            onChange={setScreenReaderOptimized}
          />
        </div>
      </section>

      <p className={`auth-status auth-status--${statusTone}`} role={statusTone === "error" ? "alert" : "status"}>
        {statusMessage}
      </p>

      <div className="settings-actions">
        <button className="button button--ghost" disabled={saving} onClick={handleDiscard} type="button">
          Discard changes
        </button>
        <button className="button button--primary" disabled={saving} onClick={handleSave} type="button">
          {saving ? "Saving..." : "Save archive settings"}
        </button>
      </div>
    </div>
  );
}

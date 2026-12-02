"use client";

import React, { useState } from "react";

import type { ArchiveTheme, MemberPreferences } from "@/src/modules/settings/domain/settings-types";

type StatusTone = "neutral" | "success" | "error";

/** The localized settings-workbench copy, resolved server-side and passed in as plain strings. */
export type SettingsWorkbenchLabels = {
  statusDefault: string;
  statusDiscarded: string;
  errorProfile: string;
  errorPreferences: string;
  statusSaved: string;
  errorSave: string;
  fullName: string;
  fullNamePlaceholder: string;
  emailAddress: string;
  emailPlaceholder: string;
  emailHint: string;
  appearanceTitle: string;
  themeLabel: string;
  themeDark: string;
  themeLight: string;
  themeSystem: string;
  fontScaleLabel: string;
  fontScaleCompact: string;
  fontScaleSpacious: string;
  notificationsTitle: string;
  emailDispatchLabel: string;
  emailDispatchDescription: string;
  systemPushLabel: string;
  systemPushDescription: string;
  weeklyRoundupsLabel: string;
  weeklyRoundupsDescription: string;
  accessibilityTitle: string;
  screenReaderLabel: string;
  screenReaderDescription: string;
  membershipTitle: string;
  autoReconcileLabel: string;
  autoReconcileDescription: string;
  discard: string;
  saving: string;
  save: string;
};

/** English fallbacks, so a surface that has not threaded labels through still renders copy. */
const DEFAULT_LABELS: SettingsWorkbenchLabels = {
  statusDefault: "Update your account details and archive preferences, then save.",
  statusDiscarded: "Changes discarded.",
  errorProfile: "Could not update your account details.",
  errorPreferences: "Could not update your preferences.",
  statusSaved: "Archive settings saved.",
  errorSave: "Could not save your settings.",
  fullName: "Full name",
  fullNamePlaceholder: "Your name",
  emailAddress: "Email address",
  emailPlaceholder: "member@example.com",
  emailHint:
    "Your email is only used to send your password-reset code and, when Email Dispatch is on, your archive digests. It is never shown on your public profile.",
  appearanceTitle: "Appearance",
  themeLabel: "Archive theme",
  themeDark: "Dark",
  themeLight: "Light",
  themeSystem: "System",
  fontScaleLabel: "Font size",
  fontScaleCompact: "Compact",
  fontScaleSpacious: "Spacious",
  notificationsTitle: "Notifications",
  emailDispatchLabel: "Email dispatch",
  emailDispatchDescription: "Activity reports & archive digests",
  systemPushLabel: "System push",
  systemPushDescription: "Real-time alerts in your dashboard",
  weeklyRoundupsLabel: "Weekly roundups",
  weeklyRoundupsDescription: "Curated knowledge from the community",
  accessibilityTitle: "Accessibility",
  screenReaderLabel: "Screen reader optimization",
  screenReaderDescription:
    "Enhance ARIA labels and semantic structure for screen readers and assistive technologies.",
  membershipTitle: "Membership",
  autoReconcileLabel: "Automatic payment check",
  autoReconcileDescription:
    "When you open the billing page, check with bKash whether a pending payment has completed and activate your membership automatically. Off by default.",
  discard: "Discard changes",
  saving: "Saving...",
  save: "Save archive settings",
};

const THEME_OPTIONS: { value: ArchiveTheme; labelKey: "themeDark" | "themeLight" | "themeSystem" }[] = [
  { value: "dark", labelKey: "themeDark" },
  { value: "light", labelKey: "themeLight" },
  { value: "system", labelKey: "themeSystem" },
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
  labels = DEFAULT_LABELS,
}: {
  initialDisplayName: string;
  initialEmail?: string;
  initialPreferences: MemberPreferences;
  labels?: SettingsWorkbenchLabels;
}) {
  const [displayName, setDisplayName] = useState(initialDisplayName);
  const [email, setEmail] = useState(initialEmail ?? "");
  const [theme, setTheme] = useState<ArchiveTheme>(initialPreferences.theme);
  const [fontScale, setFontScale] = useState(initialPreferences.fontScale);
  const [emailDispatch, setEmailDispatch] = useState(initialPreferences.emailDispatch);
  const [systemPush, setSystemPush] = useState(initialPreferences.systemPush);
  const [weeklyRoundups, setWeeklyRoundups] = useState(initialPreferences.weeklyRoundups);
  const [screenReaderOptimized, setScreenReaderOptimized] = useState(initialPreferences.screenReaderOptimized);
  const [autoReconcilePayments, setAutoReconcilePayments] = useState(initialPreferences.autoReconcilePayments);
  const [saving, setSaving] = useState(false);
  const [statusTone, setStatusTone] = useState<StatusTone>("neutral");
  const [statusMessage, setStatusMessage] = useState(labels.statusDefault);

  function handleDiscard() {
    setDisplayName(initialDisplayName);
    setEmail(initialEmail ?? "");
    setTheme(initialPreferences.theme);
    setFontScale(initialPreferences.fontScale);
    setEmailDispatch(initialPreferences.emailDispatch);
    setSystemPush(initialPreferences.systemPush);
    setWeeklyRoundups(initialPreferences.weeklyRoundups);
    setScreenReaderOptimized(initialPreferences.screenReaderOptimized);
    setAutoReconcilePayments(initialPreferences.autoReconcilePayments);
    setStatusTone("neutral");
    setStatusMessage(labels.statusDiscarded);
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
            autoReconcilePayments,
          }),
        }),
      ]);

      if (!profileResponse.ok) {
        const payload = (await profileResponse.json()) as { error?: { message?: string } };
        throw new Error(payload.error?.message || labels.errorProfile);
      }

      if (!preferencesResponse.ok) {
        const payload = (await preferencesResponse.json()) as { error?: { message?: string } };
        throw new Error(payload.error?.message || labels.errorPreferences);
      }

      setStatusTone("success");
      setStatusMessage(labels.statusSaved);
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.errorSave);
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
              <span>{labels.fullName}</span>
              <input
                name="settings-display-name"
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder={labels.fullNamePlaceholder}
                type="text"
                value={displayName}
              />
            </label>
            <label className="field">
              <span>{labels.emailAddress}</span>
              <input
                name="settings-email"
                onChange={(event) => setEmail(event.target.value)}
                placeholder={labels.emailPlaceholder}
                type="email"
                value={email}
              />
            </label>
          </div>
          <p className="settings-hint">{labels.emailHint}</p>
        </div>
      </div>

      <div className="settings-grid">
        <section className="settings-section">
          <h3 className="settings-section__title">{labels.appearanceTitle}</h3>
          <div className="settings-card">
            <div className="settings-field">
              <span className="settings-field__label">{labels.themeLabel}</span>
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
                    <span>{labels[option.labelKey]}</span>
                  </button>
                ))}
              </div>
            </div>

            <label className="settings-field">
              <span className="settings-field__head">
                <span className="settings-field__label">{labels.fontScaleLabel}</span>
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
                <span>{labels.fontScaleCompact}</span>
                <span>{labels.fontScaleSpacious}</span>
              </span>
            </label>
          </div>
        </section>

        <section className="settings-section">
          <h3 className="settings-section__title">{labels.notificationsTitle}</h3>
          <div className="settings-card">
            <ToggleRow
              checked={emailDispatch}
              description={labels.emailDispatchDescription}
              label={labels.emailDispatchLabel}
              onChange={setEmailDispatch}
            />
            <ToggleRow
              checked={systemPush}
              description={labels.systemPushDescription}
              label={labels.systemPushLabel}
              onChange={setSystemPush}
            />
            <ToggleRow
              checked={weeklyRoundups}
              description={labels.weeklyRoundupsDescription}
              label={labels.weeklyRoundupsLabel}
              onChange={setWeeklyRoundups}
            />
          </div>
        </section>
      </div>

      <section className="settings-section">
        <h3 className="settings-section__title">{labels.membershipTitle}</h3>
        <div className="settings-card">
          <ToggleRow
            checked={autoReconcilePayments}
            description={labels.autoReconcileDescription}
            label={labels.autoReconcileLabel}
            onChange={setAutoReconcilePayments}
          />
        </div>
      </section>

      <section className="settings-section">
        <h3 className="settings-section__title">{labels.accessibilityTitle}</h3>
        <div className="settings-card">
          <ToggleRow
            checked={screenReaderOptimized}
            description={labels.screenReaderDescription}
            label={labels.screenReaderLabel}
            onChange={setScreenReaderOptimized}
          />
        </div>
      </section>

      <p className={`auth-status auth-status--${statusTone}`} role={statusTone === "error" ? "alert" : "status"}>
        {statusMessage}
      </p>

      <div className="settings-actions">
        <button className="button button--ghost" disabled={saving} onClick={handleDiscard} type="button">
          {labels.discard}
        </button>
        <button className="button button--primary" disabled={saving} onClick={handleSave} type="button">
          {saving ? labels.saving : labels.save}
        </button>
      </div>
    </div>
  );
}

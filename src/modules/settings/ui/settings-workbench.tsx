"use client";

import React, { useState } from "react";

import { ConfirmDialog } from "@/src/modules/experience/ui/consumer/primitives";
import { applyViewerPreferences, type ViewerViewPreferences } from "@/src/modules/experience/ui/consumer/viewer-preferences";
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
  brandSoundLabel: string;
  brandSoundDescription: string;
  brandSoundHint: string;
  notificationsTitle: string;
  notificationsEmailTitle: string;
  notificationsPushTitle: string;
  notificationsAccountTitle: string;
  emailDispatchLabel: string;
  emailDispatchDescription: string;
  systemPushLabel: string;
  systemPushDescription: string;
  weeklyRoundupsLabel: string;
  weeklyRoundupsDescription: string;
  notifySecurityLabel: string;
  notifySecurityDescription: string;
  notifySecurityHint: string;
  notifyMembershipLabel: string;
  notifyMembershipDescription: string;
  notifyContentLabel: string;
  notifyContentDescription: string;
  notifyCommunityLabel: string;
  notifyCommunityDescription: string;
  notifySessionsLabel: string;
  notifySessionsDescription: string;
  unsubscribeAll: string;
  unsubscribeAllTitle: string;
  unsubscribeAllBody: string;
  unsubscribeAllConfirm: string;
  unsubscribeAllCancel: string;
  accessibilityTitle: string;
  screenReaderLabel: string;
  screenReaderDescription: string;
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
  brandSoundLabel: "Brand sting sound",
  brandSoundDescription: "Play the Okkhor sonic logo after you sign in",
  brandSoundHint: "The sign-in sting still runs its animation; this only controls the sound.",
  notificationsTitle: "Notifications",
  notificationsEmailTitle: "Email",
  notificationsPushTitle: "Push notifications",
  notificationsAccountTitle: "Your Account",
  emailDispatchLabel: "Email dispatch",
  emailDispatchDescription: "Activity reports & archive digests",
  systemPushLabel: "System push",
  systemPushDescription: "Real-time alerts in your dashboard",
  weeklyRoundupsLabel: "Weekly roundups",
  weeklyRoundupsDescription: "Curated knowledge from the community",
  notifySecurityLabel: "Security alerts",
  notifySecurityDescription: "New sign-ins and password changes",
  notifySecurityHint: "Always on — account-security alerts can't be turned off.",
  notifyMembershipLabel: "Membership",
  notifyMembershipDescription: "Activation and renewal reminders",
  notifyContentLabel: "Content & review",
  notifyContentDescription: "Publishing and review outcomes",
  notifyCommunityLabel: "Community",
  notifyCommunityDescription: "Replies and moderation outcomes",
  notifySessionsLabel: "Journal club",
  notifySessionsDescription: "RSVP confirmations and session changes",
  unsubscribeAll: "Unsubscribe from all",
  unsubscribeAllTitle: "Unsubscribe from all notifications?",
  unsubscribeAllBody:
    "This turns off every optional notification channel. Security alerts stay on so we can still warn you about account changes.",
  unsubscribeAllConfirm: "Unsubscribe from all",
  unsubscribeAllCancel: "Keep them on",
  accessibilityTitle: "Accessibility",
  screenReaderLabel: "Screen reader optimization",
  screenReaderDescription:
    "Enhance ARIA labels and semantic structure for screen readers and assistive technologies.",
  discard: "Discard changes",
  saving: "Saving...",
  save: "Save archive settings",
};

const THEME_OPTIONS: { value: ArchiveTheme; labelKey: "themeDark" | "themeLight" | "themeSystem" }[] = [
  { value: "dark", labelKey: "themeDark" },
  { value: "light", labelKey: "themeLight" },
  { value: "system", labelKey: "themeSystem" },
];

/**
 * Mirror of `brandSound` for the shell: the sign-in sting reads this without a round-trip, since it
 * fires on the sign-in screen where no preferences fetch has happened yet. Written on save; an
 * absent key means "on" (the default).
 */
const BRAND_SOUND_STORAGE_KEY = "okkhor_brand_sound";

function ToggleRow({
  label,
  description,
  checked,
  onChange,
  hint,
  disabled = false,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <div className="settings-toggle-row">
      <div className="settings-toggle-row__text">
        <strong>{label}</strong>
        <span>{description}</span>
        {hint ? <span className="settings-toggle-row__hint">{hint}</span> : null}
      </div>
      <button
        aria-checked={checked}
        aria-disabled={disabled}
        aria-label={label}
        className={`settings-switch${checked ? " settings-switch--on" : ""}${
          disabled ? " settings-switch--locked" : ""
        }`}
        disabled={disabled}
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
  const [notifySecurity, setNotifySecurity] = useState(initialPreferences.notifySecurity);
  const [notifyMembership, setNotifyMembership] = useState(initialPreferences.notifyMembership);
  const [notifyContent, setNotifyContent] = useState(initialPreferences.notifyContent);
  const [notifyCommunity, setNotifyCommunity] = useState(initialPreferences.notifyCommunity);
  const [notifySessions, setNotifySessions] = useState(initialPreferences.notifySessions);
  const [brandSound, setBrandSound] = useState(initialPreferences.brandSound);
  const [screenReaderOptimized, setScreenReaderOptimized] = useState(initialPreferences.screenReaderOptimized);
  const [saving, setSaving] = useState(false);
  const [confirmUnsubscribeOpen, setConfirmUnsubscribeOpen] = useState(false);
  const [statusTone, setStatusTone] = useState<StatusTone>("neutral");
  const [statusMessage, setStatusMessage] = useState(labels.statusDefault);

  /**
   * Pushes the appearance choices to the live document right away, so Dark/Light/System, the font
   * size, and screen-reader mode preview as the member picks them instead of only after Save.
   * Persistence stays Save's job; Discard re-applies the server-rendered values.
   */
  function applyAppearance(overrides: Partial<ViewerViewPreferences>) {
    applyViewerPreferences({ theme, fontScale, screenReaderOptimized, ...overrides });
  }

  function handleDiscard() {
    setDisplayName(initialDisplayName);
    setEmail(initialEmail ?? "");
    setTheme(initialPreferences.theme);
    setFontScale(initialPreferences.fontScale);
    setEmailDispatch(initialPreferences.emailDispatch);
    setSystemPush(initialPreferences.systemPush);
    setWeeklyRoundups(initialPreferences.weeklyRoundups);
    setNotifySecurity(initialPreferences.notifySecurity);
    setNotifyMembership(initialPreferences.notifyMembership);
    setNotifyContent(initialPreferences.notifyContent);
    setNotifyCommunity(initialPreferences.notifyCommunity);
    setNotifySessions(initialPreferences.notifySessions);
    setBrandSound(initialPreferences.brandSound);
    setScreenReaderOptimized(initialPreferences.screenReaderOptimized);
    applyAppearance({
      theme: initialPreferences.theme,
      fontScale: initialPreferences.fontScale,
      screenReaderOptimized: initialPreferences.screenReaderOptimized,
    });
    setStatusTone("neutral");
    setStatusMessage(labels.statusDiscarded);
  }

  /** Mute every optional channel at once. `notifySecurity` is deliberately never written off: it is
   * the one alert the member cannot lose, so the escape hatch stops short of it. */
  function handleUnsubscribeAll() {
    setEmailDispatch(false);
    setSystemPush(false);
    setWeeklyRoundups(false);
    setNotifyMembership(false);
    setNotifyContent(false);
    setNotifyCommunity(false);
    setNotifySessions(false);
    setConfirmUnsubscribeOpen(false);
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
            notifySecurity,
            notifyMembership,
            notifyContent,
            notifyCommunity,
            notifySessions,
            brandSound,
            screenReaderOptimized,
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

      try {
        window.localStorage.setItem(BRAND_SOUND_STORAGE_KEY, brandSound ? "1" : "0");
      } catch {
        // Storage may be unavailable (private mode, disabled cookies); the shell then keeps the
        // default. The saved preference remains authoritative on the next authenticated fetch.
      }

      // Apply the three rendering preferences to the live document immediately, so a save is visible
      // without a reload. The shell reconciles them on mount via the same applier, but this page is
      // already mounted, so its island applies them here (`settings-slice.md` §4).
      applyViewerPreferences({ theme, fontScale, screenReaderOptimized });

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
              <div aria-label={labels.themeLabel} className="settings-theme-grid" role="group">
                {THEME_OPTIONS.map((option) => (
                  <button
                    aria-pressed={theme === option.value}
                    className={`settings-theme-option${
                      theme === option.value ? " settings-theme-option--active" : ""
                    }`}
                    key={option.value}
                    onClick={() => {
                      setTheme(option.value);
                      applyAppearance({ theme: option.value });
                    }}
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
                aria-label={labels.fontScaleLabel}
                max={24}
                min={12}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  setFontScale(next);
                  applyAppearance({ fontScale: next });
                }}
                step={1}
                type="range"
                value={fontScale}
              />
              <span className="settings-field__hints">
                <span>{labels.fontScaleCompact}</span>
                <span>{labels.fontScaleSpacious}</span>
              </span>
            </label>

            <ToggleRow
              checked={brandSound}
              description={labels.brandSoundDescription}
              hint={labels.brandSoundHint}
              label={labels.brandSoundLabel}
              onChange={setBrandSound}
            />
          </div>
        </section>

        <section className="settings-section">
          <h3 className="settings-section__title">{labels.notificationsTitle}</h3>
          <div className="settings-card">
            <fieldset className="settings-group">
              <legend className="settings-group__legend">{labels.notificationsEmailTitle}</legend>
              <ToggleRow
                checked={emailDispatch}
                description={labels.emailDispatchDescription}
                label={labels.emailDispatchLabel}
                onChange={setEmailDispatch}
              />
              <ToggleRow
                checked={weeklyRoundups}
                description={labels.weeklyRoundupsDescription}
                label={labels.weeklyRoundupsLabel}
                onChange={setWeeklyRoundups}
              />
            </fieldset>
            <fieldset className="settings-group">
              <legend className="settings-group__legend">{labels.notificationsPushTitle}</legend>
              <ToggleRow
                checked={systemPush}
                description={labels.systemPushDescription}
                label={labels.systemPushLabel}
                onChange={setSystemPush}
              />
              <ToggleRow
                checked={notifyMembership}
                description={labels.notifyMembershipDescription}
                label={labels.notifyMembershipLabel}
                onChange={setNotifyMembership}
              />
              <ToggleRow
                checked={notifyContent}
                description={labels.notifyContentDescription}
                label={labels.notifyContentLabel}
                onChange={setNotifyContent}
              />
              <ToggleRow
                checked={notifyCommunity}
                description={labels.notifyCommunityDescription}
                label={labels.notifyCommunityLabel}
                onChange={setNotifyCommunity}
              />
              <ToggleRow
                checked={notifySessions}
                description={labels.notifySessionsDescription}
                label={labels.notifySessionsLabel}
                onChange={setNotifySessions}
              />
            </fieldset>
            <fieldset className="settings-group">
              <legend className="settings-group__legend">{labels.notificationsAccountTitle}</legend>
              <ToggleRow
                checked={notifySecurity}
                description={labels.notifySecurityDescription}
                disabled
                hint={labels.notifySecurityHint}
                label={labels.notifySecurityLabel}
                onChange={setNotifySecurity}
              />
            </fieldset>
            <div className="settings-group__footer">
              <button
                className="button button--ghost"
                onClick={() => setConfirmUnsubscribeOpen(true)}
                type="button"
              >
                {labels.unsubscribeAll}
              </button>
            </div>
          </div>
        </section>
      </div>

      <section className="settings-section">
        <h3 className="settings-section__title">{labels.accessibilityTitle}</h3>
        <div className="settings-card">
          <ToggleRow
            checked={screenReaderOptimized}
            description={labels.screenReaderDescription}
            label={labels.screenReaderLabel}
            onChange={(next) => {
              setScreenReaderOptimized(next);
              applyAppearance({ screenReaderOptimized: next });
            }}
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

      <ConfirmDialog
        body={labels.unsubscribeAllBody}
        cancelLabel={labels.unsubscribeAllCancel}
        confirmLabel={labels.unsubscribeAllConfirm}
        onCancel={() => setConfirmUnsubscribeOpen(false)}
        onConfirm={handleUnsubscribeAll}
        open={confirmUnsubscribeOpen}
        title={labels.unsubscribeAllTitle}
      />
    </div>
  );
}

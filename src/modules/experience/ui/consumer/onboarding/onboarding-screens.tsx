import { AuthBackdrop } from "@/src/modules/identity/ui/auth-backdrop";
import { MultiProfilePanel } from "@/src/modules/identity/ui/multi-profile-panel";
import { ProfileDetailsForm } from "@/src/modules/identity/ui/profile-details-form";
import { LocaleSwitch } from "@/src/modules/experience/ui/locale-switch";
import { t, type Locale } from "@/src/modules/experience/i18n";

import { HeroFrame } from "../primitives/hero";
import { PrimaryAction, SecondaryAction } from "../primitives/action";
import { ImmersiveSurface } from "../primitives/surface-canvas";
import type { OnboardingLabels } from "./onboarding-labels";
import { TastePicker, type TastePickerItem } from "./taste-picker";

export type OnboardingScreenProps = {
  step: "language" | "devices" | "profile" | "taste";
  labels: OnboardingLabels;
  locale: Locale;
  /** "Step N of M", already interpolated server-side. */
  progressLabel: string;
  /** The next step's locale-prefixed href, or the finish href on the last step. */
  nextStepHref: string;
  /** Where the sequence ends (the member's `next`, or `/home`). */
  finishHref: string;
  profileDefaults: { displayName: string; bio: string };
  tasteItems: TastePickerItem[];
  tasteSelected: string[];
  tasteLimit: number;
};

/**
 * The post-signup onboarding canvas (`/onboarding`). One immersive surface, one step per render,
 * every string pre-resolved (`ADR-002`). The route (`?step=`) decides which step shows; each step
 * reuses a shipped write path rather than inventing one: the language step the `LocaleSwitch`
 * (ADR-012), the profile step the `ProfileDetailsForm` (`PATCH /api/auth/profile`), the taste step
 * the library save endpoints (via `TastePicker`).
 *
 * The sequence renders on the Disney+ field (`palette="product"`), so the look comes from Disney+
 * while the step order comes from Netflix.
 */
export function OnboardingScreen({
  step,
  labels,
  locale,
  progressLabel,
  nextStepHref,
  finishHref,
  profileDefaults,
  tasteItems,
  tasteSelected,
  tasteLimit,
}: OnboardingScreenProps) {
  return (
    <ImmersiveSurface backdrop={<AuthBackdrop />} palette="product">
      <div className="mx-auto w-full max-w-[1188px] px-6 pt-8 lg:px-12">
        <p className="text-xs font-bold uppercase tracking-[0.28em] text-primary">{labels.eyebrow}</p>
        <p className="mt-1 text-sm text-on-surface-variant">{progressLabel}</p>
      </div>

      {step === "language" ? (
        <LanguageStep labels={labels} locale={locale} nextStepHref={nextStepHref} />
      ) : null}
      {step === "devices" ? (
        <DevicesStep labels={labels} nextStepHref={nextStepHref} />
      ) : null}
      {step === "profile" ? (
        <ProfileStep labels={labels} profileDefaults={profileDefaults} nextStepHref={nextStepHref} />
      ) : null}
      {step === "taste" ? (
        <TasteStep
          labels={labels}
          tasteItems={tasteItems}
          tasteSelected={tasteSelected}
          tasteLimit={tasteLimit}
          finishHref={finishHref}
        />
      ) : null}
    </ImmersiveSurface>
  );
}

function LanguageStep({
  labels,
  locale,
  nextStepHref,
}: {
  labels: OnboardingLabels;
  locale: Locale;
  nextStepHref: string;
}) {
  return (
    <HeroFrame
      variant="immersive"
      eyebrow={labels.title}
      title={labels.language.title}
      lead={labels.language.lead}
      actions={
        <>
          <LocaleSwitch
            current={locale}
            labels={{
              // The same chrome copy the header switch already renders (`chrome.locale*`).
              label: t(locale, "chrome.localeLabel"),
              en: t(locale, "chrome.localeEn"),
              bn: t(locale, "chrome.localeBn"),
            }}
          />
          <PrimaryAction href={nextStepHref}>{labels.language.continue}</PrimaryAction>
        </>
      }
    />
  );
}

function DevicesStep({
  labels,
  nextStepHref,
}: {
  labels: OnboardingLabels;
  nextStepHref: string;
}) {
  return (
    <>
      <HeroFrame
        variant="immersive"
        eyebrow={labels.title}
        title={labels.devices.title}
        lead={labels.devices.lead}
      />
      <div className="mx-auto w-full max-w-[1188px] px-6 pb-16 lg:px-12">
        <MultiProfilePanel
          mode="devices"
          nextStepHref={nextStepHref}
          continueLabel={labels.devices.continue}
        />
      </div>
    </>
  );
}

function ProfileStep({
  labels,
  profileDefaults,
  nextStepHref,
}: {
  labels: OnboardingLabels;
  profileDefaults: { displayName: string; bio: string };
  nextStepHref: string;
}) {
  const initials =
    profileDefaults.displayName
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0] ?? "")
      .join("")
      .toUpperCase() || "?";

  return (
    <>
      <HeroFrame
        variant="immersive"
        eyebrow={labels.title}
        title={labels.profile.title}
        lead={labels.profile.lead}
      />
      <div className="mx-auto w-full max-w-[1188px] px-6 pb-16 lg:px-12">
        {/* Disney+'s Edit Profile is two-column with the avatar preview on the right. */}
        <div className="grid gap-10 md:grid-cols-[minmax(0,1fr)_16rem] md:items-start">
          <div>
            {/* The exact island /account/profile renders — the same PATCH /api/auth/profile write
                path, presented here as a first-run step instead of a settings edit. */}
            <ProfileDetailsForm
              initialBio={profileDefaults.bio}
              initialDisplayName={profileDefaults.displayName}
              labels={{
                displayName: labels.profile.displayName,
                bio: labels.profile.bio,
                // The island's submit is a *save*; the step's primary below is the *continue*.
                // Sharing `labels.profile.continue` here rendered two identical "Continue" buttons.
                save: labels.profile.save,
                saving: labels.profile.saving,
                saved: labels.profile.saved,
                saveFailed: labels.profile.saveFailed,
                unchangedHint: labels.profile.unchangedHint,
              }}
            />
            <div className="mt-8">
              <MultiProfilePanel mode="profiles" />
            </div>
            <div className="mt-6 flex items-center gap-3">
              <PrimaryAction href={nextStepHref}>{labels.profile.continue}</PrimaryAction>
              <SecondaryAction href={nextStepHref} variant="immersive">
                {labels.profile.skip}
              </SecondaryAction>
            </div>
          </div>

          <div className="flex flex-col items-center gap-3">
            <span
              aria-hidden
              className="flex h-32 w-32 items-center justify-center rounded-full border border-outline-variant bg-surface-container font-headline text-4xl font-extrabold text-on-surface"
            >
              {initials}
            </span>
            <p className="text-xs text-on-surface-variant">{profileDefaults.displayName}</p>
          </div>
        </div>
      </div>
    </>
  );
}

function TasteStep({
  labels,
  tasteItems,
  tasteSelected,
  tasteLimit,
  finishHref,
}: {
  labels: OnboardingLabels;
  tasteItems: TastePickerItem[];
  tasteSelected: string[];
  tasteLimit: number;
  finishHref: string;
}) {
  return (
    <>
      <HeroFrame
        variant="immersive"
        eyebrow={labels.title}
        title={labels.taste.title}
        lead={labels.taste.lead}
      />
      <div className="mx-auto w-full max-w-[1188px] px-6 pb-16 lg:px-12">
        <TastePicker
          finishHref={finishHref}
          initialSelected={tasteSelected}
          items={tasteItems}
          labels={{
            hint: labels.taste.hint,
            selected: labels.taste.selected,
            saved: labels.taste.saved,
            error: labels.taste.error,
          }}
          limit={tasteLimit}
        />
        <div className="mt-6 flex items-center gap-3">
          <PrimaryAction href={finishHref}>{labels.taste.continue}</PrimaryAction>
          <SecondaryAction href={finishHref} variant="immersive">
            {labels.taste.skip}
          </SecondaryAction>
        </div>
      </div>
    </>
  );
}

/**
 * The pre-resolved copy the onboarding screens render. Every field is a plain string, assembled
 * server-side in `buildOnboardingLabels` (`ADR-002`) — no client island ever imports the catalog.
 */
export type OnboardingLabels = {
  eyebrow: string;
  title: string;
  language: {
    title: string;
    lead: string;
    continue: string;
  };
  devices: {
    title: string;
    lead: string;
    continue: string;
  };
  profile: {
    title: string;
    lead: string;
    displayName: string;
    bio: string;
    continue: string;
    skip: string;
    /** The editor's own submit copy — distinct from `continue`, which advances the step. */
    save: string;
    saving: string;
    saved: string;
    saveFailed: string;
    /** Explains why the editor's Save is disabled while nothing has changed. */
    unchangedHint: string;
  };
  taste: {
    title: string;
    lead: string;
    hint: string;
    selected: string;
    continue: string;
    skip: string;
    saved: string;
    error: string;
    signIn: string;
  };
};

/** The labels `LocaleSwitch` needs, re-exported so the language step's import stays one-line. */
export type { LocaleSwitchLabels } from "@/src/modules/experience/ui/locale-switch";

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
  profile: {
    title: string;
    lead: string;
    displayName: string;
    bio: string;
    continue: string;
    skip: string;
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

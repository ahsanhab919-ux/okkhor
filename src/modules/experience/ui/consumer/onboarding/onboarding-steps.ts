import { localizePath } from "@/src/modules/platform/domain/locale-path";
import type { Locale } from "@/src/modules/experience/i18n";

/** The onboarding route. Deliberately top-level (not `/account/*`) so it inherits no Hub chrome. */
export const ONBOARDING_PATH = "/onboarding";

/**
 * The first-run sequence, in the order a new member walks it. Language first (Netflix leads with
 * it, and it keeps `LocaleSwitch` on the default step — switching language re-navigates to
 * `/<locale>/onboarding` with no query, which resolves back to `language`), then the profile the
 * member's saves and citations will carry, then the taste montage that seeds the home rails.
 */
export const ONBOARDING_STEPS = ["language", "devices", "profile", "taste"] as const;

export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

/** How many posters the taste step invites. Mirrors Netflix's "pick 3"; purely a UI cap. */
export const ONBOARDING_TASTE_LIMIT = 3;

/** A closed, total mapping: any absent or unrecognised value lands on the first step, never a 500. */
export function resolveOnboardingStep(value?: string | null): OnboardingStep {
  return (ONBOARDING_STEPS as readonly string[]).includes(value ?? "")
    ? (value as OnboardingStep)
    : ONBOARDING_STEPS[0];
}

/** The step after `step`, or `null` when `step` is the last one (the sequence is finished). */
export function nextOnboardingStep(step: OnboardingStep): OnboardingStep | null {
  return ONBOARDING_STEPS[ONBOARDING_STEPS.indexOf(step) + 1] ?? null;
}

/**
 * The absolute, locale-prefixed href for one step. `next` is the member's post-onboarding
 * destination and is carried forward through every step so the funnel never loses it.
 * `localizePath` preserves a query string (it only rewrites the leading locale segment).
 */
export function onboardingStepHref(locale: Locale, step: OnboardingStep, next?: string): string {
  const params = new URLSearchParams({ step });

  if (next) {
    params.set("next", next);
  }

  return localizePath(locale, `${ONBOARDING_PATH}?${params.toString()}`);
}

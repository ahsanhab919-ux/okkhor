import { buildOnboardingLabels } from "@/src/modules/experience/localize";
import {
  ONBOARDING_PATH,
  ONBOARDING_STEPS,
  ONBOARDING_TASTE_LIMIT,
  nextOnboardingStep,
  onboardingStepHref,
  resolveOnboardingStep,
} from "@/src/modules/experience/ui/consumer/onboarding/onboarding-steps";

describe("onboarding step machine", () => {
  it("orders the sequence language → devices → profile → taste", () => {
    expect(ONBOARDING_STEPS).toEqual(["language", "devices", "profile", "taste"]);
  });

  it("defaults an absent or unknown step to the first step, never throws", () => {
    expect(resolveOnboardingStep(undefined)).toBe("language");
    expect(resolveOnboardingStep(null)).toBe("language");
    expect(resolveOnboardingStep("")).toBe("language");
    expect(resolveOnboardingStep("nope")).toBe("language");
    expect(resolveOnboardingStep("devices")).toBe("devices");
    expect(resolveOnboardingStep("taste")).toBe("taste");
  });

  it("advances and terminates at the last step", () => {
    expect(nextOnboardingStep("language")).toBe("devices");
    expect(nextOnboardingStep("devices")).toBe("profile");
    expect(nextOnboardingStep("profile")).toBe("taste");
    expect(nextOnboardingStep("taste")).toBeNull();
  });

  it("builds a locale-prefixed step href that carries `next` through", () => {
    expect(onboardingStepHref("en", "profile")).toBe("/en/onboarding?step=profile");
    expect(onboardingStepHref("bn", "taste", "/home")).toBe("/bn/onboarding?step=taste&next=%2Fhome");
    expect(ONBOARDING_PATH).toBe("/onboarding");
    expect(ONBOARDING_TASTE_LIMIT).toBe(3);
  });
});

describe("buildOnboardingLabels", () => {
  it("resolves the fully-nested copy in English", () => {
    const labels = buildOnboardingLabels("en");

    expect(labels.eyebrow).toBe("Set up your desk");
    expect(labels.language.continue).toBeTruthy();
    expect(labels.profile.displayName).toBeTruthy();
    expect(labels.taste.hint).toBeTruthy();
  });

  it("resolves the copy in Bangla, distinct from English", () => {
    const en = buildOnboardingLabels("en");
    const bn = buildOnboardingLabels("bn");

    expect(bn.eyebrow).not.toBe(en.eyebrow);
    expect(bn.taste.title).not.toBe(en.taste.title);
  });
});

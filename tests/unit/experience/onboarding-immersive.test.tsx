import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { buildOnboardingLabels } from "@/src/modules/experience/localize";
import { OnboardingScreen } from "@/src/modules/experience/ui/consumer/onboarding";

// The language step's `LocaleSwitch` and the profile step's `ProfileDetailsForm` are client islands
// that read the App Router; jsdom mounts no router.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/en/onboarding",
}));

const LABELS = buildOnboardingLabels("en");

const BASE = {
  labels: LABELS,
  locale: "en" as const,
  progressLabel: "Step 1 of 3",
  nextStepHref: "/en/onboarding?step=profile",
  finishHref: "/home",
  profileDefaults: { displayName: "Rafi", bio: "" },
  tasteItems: [],
  tasteSelected: [],
  tasteLimit: 3,
};

describe("onboarding immersive canvas", () => {
  it.each(["language", "profile", "taste"] as const)(
    "paints the black canvas, one h1 and exactly one blue primary on the %s step",
    (step) => {
      const { container } = render(<OnboardingScreen step={step} {...BASE} />);
      const root = container.firstElementChild as HTMLElement;

      expect(root.className).toContain("bg-black");
      expect(root.className).toContain("okhor-shell");
      expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
      expect(container.querySelectorAll('a[class*="bg-primary"]').length).toBe(1);
    },
  );
});

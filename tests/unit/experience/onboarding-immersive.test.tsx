import { act, render, screen } from "@testing-library/react";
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
    async (step) => {
      let container!: HTMLElement;
      await act(async () => {
        ({ container } = render(<OnboardingScreen step={step} {...BASE} />));
      });
      const root = container.firstElementChild as HTMLElement;

      expect(root.className.split(/\s+/)).toContain("bg-surface");
      expect(root.className).not.toContain("bg-black");
      expect(root.className).toContain("okhor-shell");
      expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
      expect(container.querySelectorAll('a[class*="bg-primary"]').length).toBe(1);
    },
  );

  it("lays the profile step out as form-left / avatar-right", async () => {
    let container!: HTMLElement;
    await act(async () => {
      ({ container } = render(<OnboardingScreen step="profile" {...BASE} />));
    });

    // The backdrop poster wall is also a `.grid`, so target the step's two-column container by its
    // distinguishing column class instead of the first `.grid` in the tree.
    const columns = container.querySelector('[class*="md:grid-cols-[minmax(0,1fr)_16rem]"]');
    expect(columns).toBeTruthy();
    expect(columns?.className).toContain("md:grid-cols-[minmax(0,1fr)_16rem]");
    expect(screen.getByText(/rafi/i)).toBeTruthy();
  });
});

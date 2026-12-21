import { vi } from "vitest";

import OnboardingPage from "@/app/(site)/[locale]/onboarding/page";
import { ONBOARDING_PATH } from "@/src/modules/experience/ui/consumer/onboarding/onboarding-steps";

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

vi.mock("@/app/settings-session", () => ({
  getSettingsViewer: async () => undefined,
}));

vi.mock("@/app/i18n", () => ({
  getLocaleFromParams: async () => "en",
}));

describe("/onboarding guard", () => {
  it("sends an anonymous visitor to sign-in, carrying the locale-prefixed path", async () => {
    await expect(
      OnboardingPage({
        params: Promise.resolve({ locale: "en" }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow(`NEXT_REDIRECT:/auth?next=${encodeURIComponent(`/en${ONBOARDING_PATH}`)}`);
  });
});

it("funnels the welcome CTA into onboarding rather than straight to /home", async () => {
  const source = await import("node:fs/promises").then((fs) =>
    fs.readFile("app/(site)/[locale]/account/welcome/page.tsx", "utf8"),
  );

  expect(source).toContain("ONBOARDING_PATH");
  expect(source).toContain("startHref=");
});

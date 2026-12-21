import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { buildAccountOverviewLabels } from "@/src/modules/experience/localize";
import { AccountOverviewScreen } from "@/src/modules/experience/ui/consumer/account/account-overview-screen";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const VIEW = {
  planName: "Standard · Quarterly",
  membershipLine: "৳939 on 2026-06-02",
  quickLinks: [
    { label: "Change plan", href: "/account/plan" },
    { label: "Manage access and devices", href: "/account/devices" },
    { label: "Update password", href: "/account/security" },
    { label: "Edit profile", href: "/account/profile" },
  ],
};

describe("account overview immersive head", () => {
  it("paints the black canvas with one h1, one blue primary, and the quick links", () => {
    const { container } = render(
      <AccountOverviewScreen
        title="Account"
        lead="Your membership at a glance, and shortcuts to manage your account."
        view={VIEW}
        labels={buildAccountOverviewLabels("en")}
      />,
    );

    const root = container.firstElementChild as HTMLElement;
    expect(root.className.split(/\s+/)).toContain("bg-surface");
    expect(root.className).toContain("text-on-surface");
    expect(root.className).not.toContain("bg-black");
    expect(root.className.split(/\s+/)).not.toContain("dark");
    expect(screen.getByRole("heading", { level: 1, name: "Account" })).toBeTruthy();
    expect(container.querySelectorAll('a[class*="bg-primary"]').length).toBe(1);
    expect(screen.getByText("Standard · Quarterly")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Manage access and devices" })).toBeTruthy();
  });

  it("renders the no-plan line when the member has no active plan", () => {
    render(
      <AccountOverviewScreen
        title="Account"
        lead="Your membership at a glance, and shortcuts to manage your account."
        view={{ ...VIEW, planName: null, membershipLine: "You're on the free plan." }}
        labels={buildAccountOverviewLabels("en")}
      />,
    );

    expect(screen.getByText("You're on the free plan.")).toBeTruthy();
  });
});

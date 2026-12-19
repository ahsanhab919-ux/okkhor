import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { buildAccountMembershipLabels } from "@/src/modules/experience/localize";
import { AccountMembershipScreen } from "@/src/modules/experience/ui/consumer/account/account-membership-screen";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const VIEW = {
  hasPlan: true,
  planName: "Standard · Quarterly",
  entitlementRows: [{ label: "Screens at once", value: "2" }],
  nextPayment: "৳939 on 2026-06-02",
  methodName: "bKash",
  cancelAtPeriodEnd: false,
  expiresOn: "2026-06-02",
  history: [],
};

describe("membership immersive head", () => {
  it("paints the black canvas, one h1, one blue primary and a red Cancel Membership", () => {
    const { container } = render(
      <AccountMembershipScreen
        title="Membership"
        lead="Your plan details, payment method, and billing history."
        view={VIEW}
        labels={buildAccountMembershipLabels("en")}
        locale="en"
        historyCursor={null}
        planHref="/account/plan"
      />,
    );

    const root = container.firstElementChild as HTMLElement;
    expect(root.className.split(/\s+/)).toContain("bg-surface");
    expect(root.className).toContain("text-on-surface");
    expect(root.className).not.toContain("bg-black");
    expect(root.className.split(/\s+/)).not.toContain("dark");
    expect(screen.getByRole("heading", { level: 1, name: "Membership" })).toBeTruthy();
    expect(container.querySelectorAll('a[class*="bg-primary"]').length).toBe(1);

    const cancel = screen.getByRole("button", { name: "Cancel Membership" });
    expect(cancel.className).toContain("text-error");
  });

  it("offers Resume, naming the date access ends, while a cancelled window is still running", () => {
    render(
      <AccountMembershipScreen
        title="Membership"
        lead="Your plan details, payment method, and billing history."
        view={{ ...VIEW, cancelAtPeriodEnd: true }}
        labels={buildAccountMembershipLabels("en")}
        locale="en"
        historyCursor={null}
      />,
    );

    expect(screen.getByText("Your membership ends on 2026-06-02.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Resume membership" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Cancel Membership" })).toBeNull();
  });

  it("offers neither Resume nor Cancel once a cancelled window has lapsed", () => {
    render(
      <AccountMembershipScreen
        title="Membership"
        lead="Your plan details, payment method, and billing history."
        view={{ ...VIEW, cancelAtPeriodEnd: true, expiresOn: null }}
        labels={buildAccountMembershipLabels("en")}
        locale="en"
        historyCursor={null}
      />,
    );

    // `expiresOn` is null because there is no active window, so there is nothing to reinstate —
    // offering Resume here would post a resume against a membership that has already ended.
    expect(screen.queryByRole("button", { name: "Resume membership" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Cancel Membership" })).toBeNull();
  });
});

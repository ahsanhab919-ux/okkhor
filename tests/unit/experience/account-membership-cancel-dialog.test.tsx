import { fireEvent, render, screen, within } from "@testing-library/react";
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

describe("membership cancellation confirmation", () => {
  it("opens a danger dialog instead of an inline panel, and cancelling it dismisses", () => {
    render(
      <AccountMembershipScreen
        title="Membership"
        lead="Your plan details, payment method, and billing history."
        view={VIEW}
        labels={buildAccountMembershipLabels("en")}
        locale="en"
        historyCursor={null}
      />,
    );

    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Cancel Membership" }));

    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(
      within(dialog).getByText(
        "You will keep your access until 2026-06-02. After that your membership ends and you will not be charged again.",
      ),
    ).toBeTruthy();

    const confirm = within(dialog).getByRole("button", { name: "Cancel membership" });
    expect(confirm.className).toContain("bg-error");
    expect(within(dialog).getByRole("button", { name: "Keep my membership" })).toBeTruthy();

    fireEvent.click(within(dialog).getByRole("button", { name: "Keep my membership" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

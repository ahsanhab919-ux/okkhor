import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { buildAccountWelcomeLabels } from "@/src/modules/experience/localize";
import { AccountWelcomeScreen } from "@/src/modules/experience/ui/consumer/account/account-welcome-screen";

const VIEW = {
  state: "success" as const,
  receipt: {
    planName: "Standard · Quarterly",
    amount: "৳939",
    method: "bKash",
    transactionId: "TRX-123",
    date: "2026-03-04",
    renewsOn: "2026-06-02",
  },
};

describe("welcome immersive head", () => {
  it("paints the black canvas, one h1 and exactly one blue primary", () => {
    const { container } = render(
      <AccountWelcomeScreen view={VIEW} labels={buildAccountWelcomeLabels("en")} />,
    );

    const root = container.firstElementChild as HTMLElement;
    expect(root.className.split(/\s+/)).toContain("bg-surface");
    expect(root.className).not.toContain("bg-black");
    expect(root.className).toContain("okhor-shell");
    expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
    expect(container.querySelectorAll('a[class*="bg-primary"]').length).toBe(1);
  });
});

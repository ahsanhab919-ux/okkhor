import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { buildAccountPlanLabels, buildTierCards } from "@/src/modules/experience/localize";
import { AccountPlanScreen } from "@/src/modules/experience/ui/consumer/account/account-plan-screen";

function renderStep(overrides: { status?: "failed" | "cancelled" } = {}) {
  const labels = buildAccountPlanLabels("en");
  const tiers = buildTierCards("en");
  const initialPlanCode = tiers.find((entry) => entry.tier === "premium")!.plans[0].code;

  render(
    <AccountPlanScreen
      title="Plan & billing"
      lead="Choose your plan"
      tier={null}
      renewalDate={null}
      usage={{ devices: 0, streams: 0, deviceLimit: 1, streamLimit: 1 }}
      tiers={tiers}
      labels={labels}
      providers={["bkash"]}
      locale="en"
      initialPlanCode={initialPlanCode}
      next="/"
      checkoutStep
      {...overrides}
    />,
  );

  return { labels, tiers, initialPlanCode };
}

describe("the sign-up funnel's checkout step", () => {
  it("marks itself as Step 3 of 3 and hides the plan hub", () => {
    const { labels } = renderStep();

    expect(
      screen.getByText(labels.checkoutStep.replace("{current}", "3").replace("{total}", "3")),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: labels.checkoutTitle })).toBeInTheDocument();

    // No comparison grid and no method dialog — the plan is already chosen and re-stated here.
    expect(screen.queryByText(labels.compare)).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("gates the single primary CTA behind the consent checkbox", () => {
    const { labels } = renderStep();

    const cta = screen.getByRole("button", { name: labels.checkoutCta });
    expect(cta).toBeDisabled();

    fireEvent.click(screen.getByLabelText(labels.consent));
    expect(cta).toBeEnabled();
  });

  it("keeps the freemium escape, but only as a secondary link", () => {
    const { labels } = renderStep();

    const escape = screen.getByRole("link", { name: labels.continueFree });
    expect(escape).toHaveAttribute("href", "/en/archive");
    // Exactly one primary on the step: the CTA, never the escape.
    expect(escape.className).not.toContain("bg-primary");
  });
});

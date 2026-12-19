import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { buildAccountPlanLabels, buildTierCards } from "@/src/modules/experience/localize";
import { AccountPlanScreen } from "@/src/modules/experience/ui/consumer/account/account-plan-screen";

const TIERS = [
  {
    tier: "standard" as const,
    name: "Standard",
    isCurrent: true,
    maxSignedInDevices: 2,
    maxConcurrentStreams: 2,
    maxDownloads: 2,
    maxVideoHeight: 720,
    allowedDeviceTypes: ["Phone"],
    plans: [{ code: "standard-monthly", term: "monthly" as const, price: "৳349 / Monthly" }],
  },
];

describe("plan immersive head", () => {
  it("paints the black canvas, one h1 and exactly one blue primary", () => {
    const { container } = render(
      <AccountPlanScreen
        title="Plan & billing"
        lead="Your membership, limits, and upgrade options."
        tier="standard"
        renewalDate="2027-03-04"
        usage={{ devices: 1, streams: 0, deviceLimit: 2, streamLimit: 2 }}
        tiers={TIERS}
        labels={buildAccountPlanLabels("en")}
        providers={["bkash", "stripe"]}
        locale="en"
      />,
    );

    const root = container.firstElementChild as HTMLElement;
    expect(root.className.split(/\s+/)).toContain("bg-surface");
    expect(root.className).toContain("text-on-surface");
    expect(root.className).not.toContain("bg-black");
    expect(root.className.split(/\s+/)).not.toContain("dark");
    expect(container.querySelectorAll("img")).toHaveLength(0);
    expect(screen.getByRole("heading", { level: 1, name: "Plan & billing" })).toBeTruthy();
    expect(container.querySelectorAll('a[class*="bg-primary"]').length).toBe(1);
  });

  it("reviews the carried term and total, with paths to change plans or browse for free", () => {
    const labels = buildAccountPlanLabels("en");
    const tiers = buildTierCards("en");
    const mobile = tiers.find((entry) => entry.tier === "mobile")!;
    const quarterly = mobile.plans.find((entry) => entry.term === "quarterly")!;

    render(
      <AccountPlanScreen
        title="Plan & billing"
        lead="Choose your plan"
        tier={null}
        renewalDate={null}
        usage={{ devices: 1, streams: 0, deviceLimit: 1, streamLimit: 1 }}
        tiers={tiers}
        labels={labels}
        providers={["bkash"]}
        locale="en"
        initialPlanCode={quarterly.code}
      />,
    );

    const review = within(screen.getByRole("dialog", { name: labels.methodTitle }));
    expect(review.getByText(`${mobile.name} · ${labels.termNames.quarterly}`)).toBeInTheDocument();
    expect(review.getByText(labels.methodTotal)).toBeInTheDocument();
    expect(review.getByText(quarterly.price)).toBeInTheDocument();
    expect(review.getByRole("link", { name: labels.continueFree })).toHaveAttribute("href", "/en/archive");

    fireEvent.click(review.getByRole("button", { name: labels.methodCancel }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: labels.termNames.quarterly })).toHaveAttribute("aria-pressed", "true");
  });
});

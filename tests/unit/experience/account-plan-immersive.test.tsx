import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { buildAccountPlanLabels } from "@/src/modules/experience/localize";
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
    expect(root.className).toContain("bg-black");
    expect(root.className).toContain("okhor-shell");
    expect(screen.getByRole("heading", { level: 1, name: "Plan & billing" })).toBeTruthy();
    expect(container.querySelectorAll('a[class*="bg-primary"]').length).toBe(1);
  });
});

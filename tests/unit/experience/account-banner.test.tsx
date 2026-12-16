import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AccountBanner } from "@/src/modules/experience/ui/consumer/primitives/account-banner";

describe("account banner", () => {
  it("announces a success politely", () => {
    render(<AccountBanner tone="success">Membership resumed.</AccountBanner>);

    const banner = screen.getByRole("status");
    expect(banner.textContent).toContain("Membership resumed.");
    expect(banner.className).toContain("text-primary");
  });

  it("announces a failure assertively", () => {
    render(<AccountBanner tone="error">Could not cancel.</AccountBanner>);

    const banner = screen.getByRole("alert");
    expect(banner.textContent).toContain("Could not cancel.");
    expect(banner.className).toContain("text-error");
  });
});

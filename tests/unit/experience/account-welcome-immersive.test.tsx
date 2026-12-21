import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { mockRefresh } = vi.hoisted(() => ({ mockRefresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mockRefresh }),
}));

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
    expect(root.className).toContain("text-on-surface");
    expect(root.className).not.toContain("bg-black");
    expect(root.className.split(/\s+/)).not.toContain("dark");
    expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
    expect(container.querySelectorAll('a[class*="bg-primary"]').length).toBe(1);
  });

  afterEach(() => {
    vi.useRealTimers();
    mockRefresh.mockReset();
  });

  it("renders pending status with spinner and auto-polls router.refresh()", () => {
    vi.useFakeTimers();
    render(
      <AccountWelcomeScreen
        view={{ state: "pending", receipt: null }}
        labels={buildAccountWelcomeLabels("en")}
      />,
    );

    const statusRegion = screen.getByRole("status");
    expect(statusRegion).toBeInTheDocument();
    expect(statusRegion.querySelector('img[src="/brand/okkhor-loader.svg"]')).not.toBeNull();

    act(() => {
      vi.advanceTimersByTime(5100);
    });
    expect(mockRefresh).toHaveBeenCalledTimes(2);
  });

  it("renders failed state with role=alert and primary retry link", () => {
    const { container } = render(
      <AccountWelcomeScreen
        view={{ state: "failed", receipt: null }}
        labels={buildAccountWelcomeLabels("en")}
        planHref="/en/account/plan"
      />,
    );

    expect(screen.getByRole("alert")).toBeInTheDocument();
    const link = container.querySelector('a[href="/en/account/plan"]');
    expect(link).not.toBeNull();
    expect(link!.className).toContain("bg-primary");
  });
});

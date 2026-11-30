import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";

import AnalyticsScreenPage from "@/app/(okhor)/scholar-os/analytics/page";
import ScholarOsLayout from "@/app/(okhor)/scholar-os/layout";
import { registerUser } from "@/src/modules/identity/application/auth-service";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { resetNotificationStoreForTesting } from "@/src/modules/notifications/infrastructure/notification-store";
import { resetSettingsStoreForTesting } from "@/src/modules/settings/infrastructure/settings-store";
import { renderServer } from "@/tests/support/render-server";

const state = vi.hoisted(() => ({
  accessToken: undefined as string | undefined,
  pathname: "/scholar-os/analytics",
  push: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (state.accessToken ? { name, value: state.accessToken } : undefined),
  }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
  useRouter: () => ({ push: state.push }),
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

async function signInAs(): Promise<string> {
  const result = await registerUser({
    phoneNumber: "01712345678",
    displayName: "Ahsan Habib",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: ["scholar"],
  });

  state.accessToken = result.tokens.accessToken;

  return result.user.id;
}

/** Renders the Analytics page inside the real shell, the way the route group composes it. */
async function renderAnalytics() {
  await signInAs();

  return renderServer(ScholarOsLayout({ children: <AnalyticsScreenPage /> }));
}

describe("Scholar OS Analytics screen", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetSettingsStoreForTesting();
    resetNotificationStoreForTesting();
    state.accessToken = undefined;
    state.pathname = "/scholar-os/analytics";
    state.push.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("renders the screen copy, live telemetry strip, and default range preset", async () => {
    await renderAnalytics();

    expect(screen.getByText("Dashboard Overview")).toBeInTheDocument();
    expect(screen.getByTestId("scholar-os-live-telemetry")).toBeInTheDocument();
    expect(screen.getByText("Total Watch Time")).toBeInTheDocument();
    // The default range is 30d, so its figures show rather than the 7d preset's.
    expect(screen.getByText("482.4k hrs")).toBeInTheDocument();
  });

  it("swaps the figures when a different range preset is chosen", async () => {
    await renderAnalytics();

    fireEvent.click(screen.getByRole("button", { name: "Last 7 Days" }));

    expect(screen.getByText("112.6k hrs")).toBeInTheDocument();
    expect(screen.queryByText("482.4k hrs")).not.toBeInTheDocument();
  });

  it("downloads the report and raises the export toast through the shell chrome", async () => {
    const createObjectURL = vi.fn(() => "blob:mock");
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    await renderAnalytics();

    fireEvent.click(screen.getByRole("button", { name: /Export Report/ }));

    expect(createObjectURL).toHaveBeenCalled();
    expect(
      screen.getByText("Downloaded Scholar Analytics report (Last 30 Days) as CSV."),
    ).toBeInTheDocument();
  });

  it("routes the selected topic into the archive search", async () => {
    await renderAnalytics();

    fireEvent.click(screen.getByRole("button", { name: /Explore Selected Topic in Archive/ }));

    expect(state.push).toHaveBeenCalledWith("/archive?q=Quantum");
  });
});

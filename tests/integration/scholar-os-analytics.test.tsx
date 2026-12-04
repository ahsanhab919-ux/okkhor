import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";

import AnalyticsScreenPage from "@/app/(okhor)/scholar-os/analytics/page";
import ScholarOsLayout from "@/app/(okhor)/scholar-os/layout";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { resetNotificationStoreForTesting } from "@/src/modules/notifications/infrastructure/notification-store";
import { resetSettingsStoreForTesting } from "@/src/modules/settings/infrastructure/settings-store";
import {
  getMemoryWatchProgressRepository,
  resetWatchProgressStoreForTesting,
} from "@/src/modules/watch-progress/infrastructure/watch-progress-store";
import { renderServer } from "@/tests/support/render-server";

const DAY_MS = 24 * 60 * 60 * 1000;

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
  const result = await provisionUser({
    email: "member-01712345678@example.com",
    phoneNumber: "01712345678",
    displayName: "Ahsan Habib",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: ["scholar"],
  });

  state.accessToken = result.tokens.accessToken;

  return result.user.id;
}

/**
 * Seeds three watch-progress records at different ages so each range preset aggregates a distinct
 * total: a 5-hour watch today (7d+), a completed 2-hour watch 20 days back (30d+), and a 10-hour
 * watch 60 days back (quarter only).
 */
async function seedWatchTelemetry() {
  const repository = getMemoryWatchProgressRepository();
  const now = Date.now();

  await repository.saveProgress({
    userId: "u-recent",
    episodeId: "ep-recent",
    positionSeconds: 18_000,
    updatedAt: new Date(now - 1 * DAY_MS).toISOString(),
  });
  await repository.saveProgress({
    userId: "u-month",
    episodeId: "ep-month",
    positionSeconds: 7_200,
    completedAt: new Date(now - 20 * DAY_MS).toISOString(),
    updatedAt: new Date(now - 20 * DAY_MS).toISOString(),
  });
  await repository.saveProgress({
    userId: "u-quarter",
    episodeId: "ep-quarter",
    positionSeconds: 36_000,
    updatedAt: new Date(now - 60 * DAY_MS).toISOString(),
  });
}

/** Renders the Analytics page inside the real shell, the way the route group composes it. */
async function renderAnalytics() {
  await signInAs();
  await seedWatchTelemetry();

  return renderServer(ScholarOsLayout({ children: <AnalyticsScreenPage /> }));
}

describe("Scholar OS Analytics screen", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetSettingsStoreForTesting();
    resetNotificationStoreForTesting();
    resetWatchProgressStoreForTesting();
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
    // The default range is 30d: the 5-hour record plus the completed 2-hour record aggregate to
    // 7 hours, and one of the two completed gives a 50.0% completion rate.
    expect(screen.getByText("7 hrs")).toBeInTheDocument();
    expect(screen.getByText("50.0%")).toBeInTheDocument();
    expect(screen.getAllByText("Live")).toHaveLength(3);
  });

  it("swaps the live figures when a different range preset is chosen", async () => {
    await renderAnalytics();

    fireEvent.click(screen.getByRole("button", { name: "Last 7 Days" }));

    // Only the 5-hour record falls inside a 7-day window.
    expect(screen.getByText("5 hrs")).toBeInTheDocument();
    expect(screen.queryByText("7 hrs")).not.toBeInTheDocument();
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

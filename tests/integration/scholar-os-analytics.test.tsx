import { fireEvent, screen, within } from "@testing-library/react";
import React from "react";
import { vi } from "vitest";

import AnalyticsScreenPage from "@/app/(staff)/scholar-os/analytics/page";
import ScholarOsLayout from "@/app/(staff)/scholar-os/layout";
import { createContentItem } from "@/src/modules/content/application/content-service";
import { resetContentStoreForTesting } from "@/src/modules/content/infrastructure/content-store";
import { createEpisode } from "@/src/modules/episodes/application/episode-service";
import { resetEpisodeStoreForTesting } from "@/src/modules/episodes/infrastructure/episode-store";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import type { MemberAccessClaims } from "@/src/modules/identity/domain/auth-types";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { resetNotificationStoreForTesting } from "@/src/modules/notifications/infrastructure/notification-store";
import { resetSettingsStoreForTesting } from "@/src/modules/settings/infrastructure/settings-store";
import {
  getMemoryWatchProgressRepository,
  resetWatchProgressStoreForTesting,
} from "@/src/modules/watch-progress/infrastructure/watch-progress-store";
import { renderServer } from "@/tests/support/render-server";

const DAY_MS = 24 * 60 * 60 * 1000;

/** A member-scholar's access claims for a direct-service `ContentAuthor` (D5: `claims` is the source). */
function memberClaims(sub: string, roles: MemberAccessClaims["roles"]): MemberAccessClaims {
  return {
    sub,
    sessionId: "session-" + sub,
    aud: "member",
    roles,
    emailVerified: true,
    type: "access",
  };
}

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

/**
 * Provisions the scholar, then seeds a research item they authored, the episode linked to it, and
 * two watch-progress records on that episode. Analytics is creator-scoped, so the telemetry only
 * counts when it lands on an episode the scholar published — a platform-wide seed would be ignored.
 *
 * The two records are aged so each range preset aggregates a distinct total: a 5-hour watch today
 * (7d+), and a completed 2-hour watch 20 days back (30d and quarter only). At the 30d default the
 * two aggregate to 7 hours with one of the two completed (50.0%); at 7d only the 5 hours remain.
 */
async function signInScholar(): Promise<void> {
  const scholar = await provisionUser({
    email: "member-01712345678@example.com",
    phoneNumber: "01712345678",
    displayName: "Ahsan Habib",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: ["scholar"],
  });

  state.accessToken = scholar.tokens.accessToken;

  const actor = {
    id: scholar.user.id,
    roles: scholar.user.roles,
    claims: memberClaims(scholar.user.id, scholar.user.roles),
  };
  const item = await createContentItem(actor, {
    title: "Quantum Entanglement in Monsoon Telemetry",
    abstract: "A study of entangled photon pairs across the Padma delta sensor grid.",
    summaryBn: "পদ্মা ডেল্টা সেন্সর গ্রিডে এনট্যাঙ্গলড ফোটন জোড়ার একটি গবেষণা।",
    tags: ["quantum"],
    status: "submitted",
  });

  const episode = await createEpisode(
    {
      id: scholar.user.id,
      roles: scholar.user.roles,
      claims: memberClaims(scholar.user.id, scholar.user.roles),
    },
    {
      researchItemId: item.id,
      title: "How monsoon sensors exploit quantum entanglement",
      narrationLanguage: "en",
      status: "draft",
    },
  );

  const repository = getMemoryWatchProgressRepository();
  const now = Date.now();

  await repository.saveProgress({
    userId: "u-recent",
    episodeId: episode.id,
    positionSeconds: 18_000,
    updatedAt: new Date(now - 1 * DAY_MS).toISOString(),
  });
  await repository.saveProgress({
    userId: "u-month",
    episodeId: episode.id,
    positionSeconds: 7_200,
    completedAt: new Date(now - 20 * DAY_MS).toISOString(),
    updatedAt: new Date(now - 20 * DAY_MS).toISOString(),
  });
}

/** Renders the Analytics page inside the real shell, the way the route group composes it. */
async function renderAnalytics() {
  await signInScholar();

  return renderServer(ScholarOsLayout({ children: <AnalyticsScreenPage /> }));
}

describe("Scholar OS Analytics screen", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetContentStoreForTesting();
    resetEpisodeStoreForTesting();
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

  it("renders the creator-scoped copy, telemetry strip, and default range aggregation", async () => {
    await renderAnalytics();

    expect(screen.getByText("Channel Analytics")).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 }).closest("section")?.className).toContain(
      "border-b",
    );
    expect(screen.getByText("Creator Scope")).toBeInTheDocument();
    expect(screen.getByText("Watch Time")).toBeInTheDocument();

    // The counts strip reflects the scholar's own research items and videos.
    const strip = screen.getByTestId("scholar-os-live-telemetry");
    expect(within(strip).getByText("Videos")).toBeInTheDocument();
    expect(within(strip).getByText("In Review")).toBeInTheDocument();

    // The 30d default aggregates the two watches on the scholar's own episode: 5h + 2h = 7 hrs,
    // with one of the two completed -> 50.0%.
    expect(screen.getByText("7 hrs")).toBeInTheDocument();
    expect(screen.getByText("50.0%")).toBeInTheDocument();

    expect(screen.getByText("Your Videos")).toBeInTheDocument();
    expect(
      screen.getByText("How monsoon sensors exploit quantum entanglement"),
    ).toBeInTheDocument();
  });

  it("rescopes the live figures when a different range preset is chosen", async () => {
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
      screen.getByText("Downloaded Creator Analytics report (Last 30 Days) as CSV."),
    ).toBeInTheDocument();
  });

  it("shows the channel-income empty state when no revenue is attributed to the creator", async () => {
    await renderAnalytics();

    expect(screen.getByText("Channel Income")).toBeInTheDocument();
    expect(
      screen.getByText("No revenue has been attributed to your channel yet."),
    ).toBeInTheDocument();
  });
});

import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";

import SessionPage from "@/app/(site)/[locale]/sessions/[id]/page";
import SessionsPage from "@/app/(site)/[locale]/sessions/page";
import { getMemoryContentRepository, resetContentStoreForTesting } from "@/src/modules/content/infrastructure/content-store";
import { buildChromeLabels, publicNavItems } from "@/src/modules/experience/localize";
import { AppSidebar, Icon } from "@/src/modules/experience/ui";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { resetNotificationStoreForTesting } from "@/src/modules/notifications/infrastructure/notification-store";
import {
  getMemorySessionRepository,
  resetSessionStoreForTesting,
} from "@/src/modules/sessions/infrastructure/session-store";
import { resetSettingsStoreForTesting } from "@/src/modules/settings/infrastructure/settings-store";
import { renderServer } from "@/tests/support/render-server";

const cookieState = vi.hoisted(() => ({ accessToken: undefined as string | undefined }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (cookieState.accessToken ? { name, value: cookieState.accessToken } : undefined),
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/sessions",
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

function sessionUser(roles: string[], id: string) {
  return {
    id,
    phoneNumber: "+8801712345678",
    displayName: "Ahsan Habib",
    locale: "bn-BD",
    roles,
    createdAt: "2026-07-18T00:00:00.000Z",
    updatedAt: "2026-07-18T00:00:00.000Z",
    passwordUpdatedAt: "2026-07-18T00:00:00.000Z",
  };
}

async function signInAs(): Promise<string> {
  const result = await provisionUser({
    email: "member-01712345678@example.com",
    phoneNumber: "01712345678",
    displayName: "Ahsan Habib",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: ["learner"],
  });

  cookieState.accessToken = result.tokens.accessToken;

  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ user: sessionUser(["learner"], result.user.id), sessionId: "sess-12345678" }), {
        status: 200,
      }),
    ),
  );

  return result.user.id;
}

async function publishItem(id = "item-1") {
  await getMemoryContentRepository().createItem({
    id,
    title: "Sediment cores reveal rapid shifts",
    abstract: "Abstract body",
    summaryBn: "বাংলা সারসংক্ষেপ নমুনা",
    sourceLanguage: "en",
    tags: ["climate"],
    status: "published",
    publishedAt: "2026-02-10T00:00:00.000Z",
    createdAt: "2026-02-10T00:00:00.000Z",
    updatedAt: "2026-02-10T00:00:00.000Z",
  });
}

async function seedSession(id: string, hostId = "u-host") {
  await getMemorySessionRepository().createSession({
    id,
    hostId,
    researchItemId: "item-1",
    title: "Reading the Lothal record",
    description: "A live reading of the Lothal excavation record.",
    scheduledAt: "2030-01-01T09:00:00.000Z",
    durationMinutes: 60,
    location: "https://meet.example.com/okkhor",
    status: "scheduled",
    createdAt: "2026-02-10T00:00:00.000Z",
    updatedAt: "2026-02-10T00:00:00.000Z",
  });
}

describe("sessions pages", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetContentStoreForTesting();
    resetSessionStoreForTesting();
    resetNotificationStoreForTesting();
    resetSettingsStoreForTesting();
    cookieState.accessToken = undefined;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows the restricted screen to an anonymous visitor", async () => {
    await renderServer(SessionsPage({ params: Promise.resolve({ locale: "en" }) }));

    expect(screen.getByRole("heading", { name: /Sign in to view sessions/i })).toBeInTheDocument();
  });

  it("lists scheduled sessions with a link to open one", async () => {
    await signInAs();
    await publishItem("item-1");
    await seedSession("s1");

    await act(async () => {
      await renderServer(SessionsPage({ params: Promise.resolve({ locale: "en" }) }));
    });

    expect(screen.getByRole("heading", { name: /Reading the Lothal record/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /View session/i })).toHaveAttribute("href", "/sessions/s1");
    expect(screen.getByText(/On Sediment cores reveal rapid shifts/i)).toBeInTheDocument();
  });

  it("renders the session detail with the RSVP island and lets a member RSVP going", async () => {
    await signInAs();
    await publishItem("item-1");
    await seedSession("s1");

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ rsvp: { id: "r1", sessionId: "s1", memberId: "u", status: "going" } }), {
          status: 200,
        }),
      ),
    );

    await renderServer(SessionPage({ params: Promise.resolve({ id: "s1", locale: "en" }) }));

    expect(screen.getByRole("heading", { name: /Reading the Lothal record/i })).toBeInTheDocument();

    const going = screen.getByRole("button", { name: /^Going$/i });

    fireEvent.click(going);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^Going$/i })).toHaveAttribute("aria-pressed", "true");
    });
  });

  it("returns the not-found page for an unknown session", async () => {
    await signInAs();
    await publishItem("item-1");

    await expect(
      SessionPage({ params: Promise.resolve({ id: "missing", locale: "en" }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("never renders a not-going member's identity, only the going count", async () => {
    await signInAs();
    await publishItem("item-1");
    await seedSession("s1");

    await getMemorySessionRepository().upsertRsvp({
      id: "r1",
      sessionId: "s1",
      memberId: "u-going",
      status: "going",
      createdAt: "2026-02-10T00:00:00.000Z",
      updatedAt: "2026-02-10T00:00:00.000Z",
    });
    await getMemorySessionRepository().upsertRsvp({
      id: "r2",
      sessionId: "s1",
      memberId: "u-not-going",
      status: "not_going",
      createdAt: "2026-02-10T00:00:00.000Z",
      updatedAt: "2026-02-10T00:00:00.000Z",
    });

    await act(async () => {
      await renderServer(SessionPage({ params: Promise.resolve({ id: "s1", locale: "en" }) }));
    });

    expect(screen.getByText(/1 member/i)).toBeInTheDocument();
    expect(screen.queryByText(/u-going/)).not.toBeInTheDocument();
    expect(screen.queryByText(/u-not-going/)).not.toBeInTheDocument();
  });

  it("renders the Sessions nav entry and the calendar icon", () => {
    render(
      <AppSidebar
        activeHref="/sessions"
        items={publicNavItems("en")}
        labels={buildChromeLabels("en")}
      />,
    );

    expect(screen.getByRole("link", { name: "Sessions" })).toHaveAttribute("href", "/sessions");

    const { container } = render(<Icon name="calendar" />);

    expect(container.querySelector("svg")).toBeTruthy();
  });
});

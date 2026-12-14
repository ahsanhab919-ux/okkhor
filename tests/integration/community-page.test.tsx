import React from "react";
import { fireEvent, screen } from "@testing-library/react";
import { vi } from "vitest";

import CommunityThreadPage from "@/app/(site)/[locale]/community/[id]/page";
import CommunityNewThreadPage from "@/app/(site)/[locale]/community/new/page";
import CommunityPage from "@/app/(site)/[locale]/community/page";
import {
  getMemoryCommunityRepository,
  resetCommunityStoreForTesting,
} from "@/src/modules/community/infrastructure/community-store";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { resetNotificationStoreForTesting } from "@/src/modules/notifications/infrastructure/notification-store";
import { resetSettingsStoreForTesting } from "@/src/modules/settings/infrastructure/settings-store";
import { renderServer } from "@/tests/support/render-server";

const state = vi.hoisted(() => ({
  accessToken: undefined as string | undefined,
  pathname: "/community",
  push: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (state.accessToken ? { name, value: state.accessToken } : undefined),
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: state.push, refresh: state.refresh }),
  usePathname: () => state.pathname,
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

async function signInAs(): Promise<string> {
  const result = await provisionUser({
    email: "member-01712345678@example.com",
    phoneNumber: "01712345678",
    displayName: "Ahsan Habib",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: ["learner"],
  });

  state.accessToken = result.tokens.accessToken;

  return result.user.id;
}

async function seedThread(id: string, title = "Indus Valley thread", authorId = "u-author") {
  await getMemoryCommunityRepository().createThread({
    id,
    authorId,
    title,
    body: "A discussion about the Lothal excavation record.",
    category: "History of Science",
    createdAt: "2026-03-01T00:00:00.000Z",
    updatedAt: "2026-03-01T00:00:00.000Z",
    moderationState: "visible",
    locked: false,
  });
}

describe("community pages", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetCommunityStoreForTesting();
    resetNotificationStoreForTesting();
    resetSettingsStoreForTesting();
    state.accessToken = undefined;
    state.pathname = "/community";
    state.push.mockReset();
    state.refresh.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("renders the hub inside the session-backed consumer shell with a start-thread entry", async () => {
    await signInAs();
    await seedThread("t1");

    await renderServer(
      CommunityPage({ params: Promise.resolve({ locale: "en" }), searchParams: Promise.resolve({}) }),
    );

    expect(screen.getByRole("heading", { name: "Community Hub" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Start a Thread/i })).toHaveAttribute(
      "href",
      "/community/new",
    );
    // Community is a public destination, so its header link renders for guest and member alike.
    expect(screen.getByRole("link", { name: "Community" })).toHaveAttribute("href", "/community");
  });

  it("lists persisted threads with a link to open one", async () => {
    await seedThread("t1");

    await renderServer(
      CommunityPage({ params: Promise.resolve({ locale: "en" }), searchParams: Promise.resolve({}) }),
    );

    expect(screen.getByRole("link", { name: /Indus Valley thread/i })).toHaveAttribute(
      "href",
      "/community/t1",
    );
    expect(screen.getByRole("link", { name: "History of Science" })).toHaveAttribute(
      "href",
      "/categories/History%20of%20Science",
    );
  });

  it("builds the hub rail from live categories and the contributor prompt", async () => {
    await seedThread("t1");

    await renderServer(
      CommunityPage({ params: Promise.resolve({ locale: "en" }), searchParams: Promise.resolve({}) }),
    );

    expect(screen.getByText("Knowledge Domains")).toBeInTheDocument();
    const categoryLinks = screen.getAllByRole("link", { name: /History of Science/ });
    expect(categoryLinks.length).toBeGreaterThan(0);
    for (const link of categoryLinks) {
      expect(link).toHaveAttribute("href", "/categories/History%20of%20Science");
    }
    expect(screen.getByRole("link", { name: /Apply Now/i })).toHaveAttribute("href", "/scholar-verify");
  });

  it("labels a discussion with its author when the member is known", async () => {
    const userId = await signInAs();
    await seedThread("t1", "Indus Valley thread", userId);

    await renderServer(
      CommunityPage({ params: Promise.resolve({ locale: "en" }), searchParams: Promise.resolve({}) }),
    );

    expect(screen.getByText("Posted by")).toBeInTheDocument();
    expect(screen.getByText("Ahsan Habib")).toBeInTheDocument();
  });

  it("renders a thread with its replies and a reply form for a signed-in member", async () => {
    await signInAs();
    await seedThread("t1");
    await getMemoryCommunityRepository().createReply({
      id: "r1",
      threadId: "t1",
      authorId: "u-author",
      body: "First reply body",
      createdAt: "2026-03-02T00:00:00.000Z",
      moderationState: "visible",
    });

    await renderServer(
      CommunityThreadPage({ params: Promise.resolve({ id: "t1", locale: "en" }) }),
    );

    expect(screen.getByRole("heading", { name: "Indus Valley thread" })).toBeInTheDocument();
    expect(screen.getByText("First reply body")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Post reply/i })).toBeInTheDocument();
  });

  it("asks a guest to sign in before replying, returning them to the thread", async () => {
    await seedThread("t1");

    await renderServer(
      CommunityThreadPage({ params: Promise.resolve({ id: "t1", locale: "en" }) }),
    );

    // A guest reads the whole thread, but replying is a write — the single-door gate asks first.
    expect(screen.getByRole("heading", { name: "Indus Valley thread" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Post reply/i })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Sign in to reply/i })).toHaveAttribute(
      "href",
      "/auth?next=%2Fcommunity%2Ft1",
    );
  });

  it("calls notFound for an unknown thread", async () => {
    await expect(
      CommunityThreadPage({ params: Promise.resolve({ id: "missing", locale: "en" }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("renders the create-thread composer with the live category suggestions", async () => {
    await signInAs();
    await seedThread("t1");

    await renderServer(CommunityNewThreadPage({ params: Promise.resolve({ locale: "en" }) }));

    expect(screen.getByLabelText(/^Title$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Body$/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "History of Science" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Post thread/i })).toBeInTheDocument();
  });

  it("gates the create-thread composer behind sign-in for a guest", async () => {
    await seedThread("t1");

    await renderServer(CommunityNewThreadPage({ params: Promise.resolve({ locale: "en" }) }));

    // No composer for a guest — the single-door gate stands in its place, with a returning next.
    expect(screen.queryByLabelText(/^Title$/i)).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Sign in to start a thread" })).toBeInTheDocument();
    const signInLinks = screen.getAllByRole("link", { name: "Sign In" });
    expect(
      signInLinks.some((link) => link.getAttribute("href") === "/auth?next=%2Fcommunity%2Fnew"),
    ).toBe(true);
  });

  it("surfaces a server validation error when the thread post fails", async () => {
    await signInAs();
    await seedThread("t1");

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({ error: { code: "COMMUNITY_VALIDATION_FAILED", message: "A title is required." } }),
          { status: 400 },
        ),
      ),
    );

    await renderServer(CommunityNewThreadPage({ params: Promise.resolve({ locale: "en" }) }));

    fireEvent.change(screen.getByLabelText(/^Title$/i), { target: { value: "New title" } });
    fireEvent.change(screen.getByLabelText(/^Body$/i), { target: { value: "Body text" } });
    fireEvent.click(screen.getByRole("button", { name: /Post thread/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("A title is required.");
  });
});

import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";

import { renderServer } from "@/tests/support/render-server";

import LibraryPage from "@/app/(site)/[locale]/library/page";
import type { ResearchItem } from "@/src/modules/content/domain/content-types";
import {
  getMemoryContentRepository,
  resetContentStoreForTesting,
} from "@/src/modules/content/infrastructure/content-store";
import type { Episode } from "@/src/modules/episodes/domain/episode-types";
import {
  getMemoryEpisodeRepository,
  resetEpisodeStoreForTesting,
} from "@/src/modules/episodes/infrastructure/episode-store";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import type { UserRole } from "@/src/modules/identity/domain/auth-types";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { saveItem } from "@/src/modules/library/application/library-service";
import { resetLibraryStoreForTesting } from "@/src/modules/library/infrastructure/library-store";
import { SaveItemButton } from "@/src/modules/library/ui/save-item-button";
import { resetNotificationStoreForTesting } from "@/src/modules/notifications/infrastructure/notification-store";
import { resetSettingsStoreForTesting } from "@/src/modules/settings/infrastructure/settings-store";
import {
  getMemoryWatchProgressRepository,
  resetWatchProgressStoreForTesting,
} from "@/src/modules/watch-progress/infrastructure/watch-progress-store";

const cookieState = vi.hoisted(() => ({ accessToken: undefined as string | undefined }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (cookieState.accessToken ? { name, value: cookieState.accessToken } : undefined),
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/library",
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

function publishedItem(overrides: Partial<ResearchItem> & { id: string }): ResearchItem {
  return {
    title: "Sediment cores reveal rapid shifts",
    abstract: "Abstract body",
    summaryBn: "বাংলা সারসংক্ষেপ নমুনা",
    sourceLanguage: "en",
    tags: ["climate"],
    status: "published",
    publishedAt: "2026-02-10T00:00:00.000Z",
    createdAt: "2026-02-10T00:00:00.000Z",
    updatedAt: "2026-02-10T00:00:00.000Z",
    ...overrides,
  };
}

/** A published episode linked to a monograph; `durationSeconds` is optional (a runtime may be absent). */
function publishedEpisode(id: string, researchItemId: string, durationSeconds?: number): Episode {
  return {
    id,
    researchItemId,
    title: "How monsoon sensors exploit quantum entanglement",
    narrationLanguage: "en",
    videoProvider: "url",
    videoReference: "https://cdn.example.test/ep.mp4",
    durationSeconds,
    accessLevel: "free",
    status: "published",
    discipline: "physics",
    notesEn: "Notes",
    notesBn: "নোট",
    tags: ["quantum"],
    captionTracks: [],
    approvedBy: "staff-1",
    publishedAt: "2026-03-12T00:00:00.000Z",
    reviewedAt: "2026-03-12T00:00:00.000Z",
    createdAt: "2026-03-12T00:00:00.000Z",
    updatedAt: "2026-03-12T00:00:00.000Z",
  };
}

function sessionUser(roles: UserRole[], id: string) {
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

describe("library pages", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetContentStoreForTesting();
    resetEpisodeStoreForTesting();
    resetLibraryStoreForTesting();
    resetNotificationStoreForTesting();
    resetSettingsStoreForTesting();
    resetWatchProgressStoreForTesting();
    cookieState.accessToken = undefined;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("lists saved items with a link to the item", async () => {
    const userId = await signInAs();

    await getMemoryContentRepository().createItem(publishedItem({ id: "a" }));
    await saveItem({ id: userId, roles: ["learner"] }, { itemId: "a" });

    await act(async () => {
      await renderServer(LibraryPage({ params: Promise.resolve({ locale: "en" }) }));
    });

    expect(screen.getByRole("heading", { name: /My Library/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Read the summary/i })).toHaveAttribute("href", "/content/a");
  });

  it("shows an empty state when nothing is saved", async () => {
    await signInAs();

    await act(async () => {
      await renderServer(LibraryPage({ params: Promise.resolve({ locale: "en" }) }));
    });

    expect(screen.getByText(/Nothing saved yet/i)).toBeInTheDocument();
  });

  it("opens on the Saved tab and reveals started titles on the Continue Watching tab", async () => {
    const userId = await signInAs();

    await getMemoryContentRepository().createItem(publishedItem({ id: "a" }));
    await getMemoryEpisodeRepository().saveEpisode(publishedEpisode("ep-a", "a", 1200));
    await getMemoryWatchProgressRepository().saveProgress({
      userId,
      episodeId: "ep-a",
      positionSeconds: 300,
      updatedAt: "2026-03-12T00:00:00.000Z",
    });

    await act(async () => {
      await renderServer(LibraryPage({ params: Promise.resolve({ locale: "en" }) }));
    });

    // The Saved tab is the landing tab, so a started-but-unsaved title is not visible until asked for.
    expect(screen.getByRole("tab", { name: "Saved" })).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByRole("link", { name: /Sediment cores reveal rapid shifts/ })).toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: "Continue Watching" }));

    expect(screen.getByRole("link", { name: /Sediment cores reveal rapid shifts/ })).toHaveAttribute(
      "href",
      "/archive/a",
    );
    expect(screen.getByRole("link", { name: /Resume/ })).toHaveAttribute("href", "/archive/a");

    // 300 / 1200 = 25%.
    const bar = screen.getByRole("link", { name: /Resume/ }).closest("article")?.querySelector('div[style*="width"]');
    expect((bar as HTMLElement | null)?.style.width).toBe("25%");
  });

  it("shows an empty state on the Continue Watching tab when nothing is in progress", async () => {
    await signInAs();

    await act(async () => {
      await renderServer(LibraryPage({ params: Promise.resolve({ locale: "en" }) }));
    });

    fireEvent.click(screen.getByRole("tab", { name: "Continue Watching" }));

    expect(screen.getByText(/Nothing in progress yet/i)).toBeInTheDocument();
  });

  it("offers sign-in to an anonymous reader", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 401 })));

    render(<SaveItemButton itemId="a" />);

    expect(await screen.findByRole("link", { name: /Sign in to save/i })).toHaveAttribute(
      "href",
      `/auth?next=${encodeURIComponent("/content/a")}`,
    );
  });

  it("shows the saved state for an item the member already saved", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ saved: true }), { status: 200 })),
    );

    render(<SaveItemButton itemId="a" />);

    expect(await screen.findByRole("button", { name: /^Saved$/i })).toBeInTheDocument();
  });

  it("saves an item and reflects the new state", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(new Response(JSON.stringify({ saved: false }), { status: 200 }))
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ item: { itemId: "a", savedAt: "2026-02-10T00:00:00.000Z" } }), {
            status: 201,
          }),
        ),
    );

    render(<SaveItemButton itemId="a" />);

    fireEvent.click(await screen.findByRole("button", { name: /^Save$/i }));

    expect(await screen.findByRole("button", { name: /^Saved$/i })).toBeInTheDocument();
  });

  it("surfaces a server error when the save fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(new Response(JSON.stringify({ saved: false }), { status: 200 }))
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({ error: { code: "LIBRARY_ITEM_NOT_FOUND", message: "The research item was not found." } }),
            { status: 404 },
          ),
        ),
    );

    render(<SaveItemButton itemId="a" />);

    fireEvent.click(await screen.findByRole("button", { name: /^Save$/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("The research item was not found.");
  });
});

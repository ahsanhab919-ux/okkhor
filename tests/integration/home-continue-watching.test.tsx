import React from "react";
import { screen, within } from "@testing-library/react";
import { vi } from "vitest";

import HomeScreenPage from "@/app/(site)/[locale]/home/page";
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
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { resetLibraryStoreForTesting } from "@/src/modules/library/infrastructure/library-store";
import { resetNotificationStoreForTesting } from "@/src/modules/notifications/infrastructure/notification-store";
import { resetSettingsStoreForTesting } from "@/src/modules/settings/infrastructure/settings-store";
import {
  getMemoryWatchProgressRepository,
  resetWatchProgressStoreForTesting,
} from "@/src/modules/watch-progress/infrastructure/watch-progress-store";
import { renderServer } from "@/tests/support/render-server";

const cookieState = vi.hoisted(() => ({ accessToken: undefined as string | undefined }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      cookieState.accessToken ? { name, value: cookieState.accessToken } : undefined,
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/home",
  redirect: (href: string) => {
    throw new Error(`NEXT_REDIRECT:${href}`);
  },
}));

/** A published monograph as the content store holds it, without going through the review workflow. */
function publishedItem(id: string, authorId: string): ResearchItem {
  return {
    id,
    title: "Quantum Entanglement in Monsoon Telemetry",
    abstract: "Entangled photon pairs across the Padma delta sensor grid.",
    summaryBn: "পদ্মা ডেল্টা সেন্সর গ্রিডে এনট্যাঙ্গলড ফোটন জোড়া।",
    sourceLanguage: "en",
    tags: ["quantum"],
    status: "published",
    publishedAt: "2026-02-10T00:00:00.000Z",
    authorId,
    createdAt: "2026-02-10T00:00:00.000Z",
    updatedAt: "2026-02-10T00:00:00.000Z",
  };
}

/** A second published monograph sharing the seed `quantum` tag, so the recommender has a real peer. */
function similarItem(id: string): ResearchItem {
  return {
    ...publishedItem(id, "author-similar"),
    title: "Entangled Sensors Over the Jamuna",
  };
}

/** A published episode linked to a monograph; `durationSeconds` is optional (a runtime may be absent). */
function publishedEpisode(
  id: string,
  researchItemId: string,
  durationSeconds: number | undefined,
): Episode {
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

interface ResumeSeed {
  itemId: string;
  itemTitle: string;
  positionSeconds: number;
  durationSeconds?: number;
}

/**
 * Signs in a member, then seeds one published monograph plus a published episode linked to it, and a
 * single unfinished watch-progress row that belongs to that member — the exact shape the rail
 * hydrates (episodeId -> research item). Authoring is bypassed: the stores are written directly.
 */
async function seedResumable(options: {
  id: string;
  positionSeconds: number;
  durationSeconds?: number;
}): Promise<ResumeSeed> {
  const member = await provisionUser({
    email: "member-01712345678@example.com",
    phoneNumber: "01712345678",
    displayName: "Ahsan Habib",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: ["learner"],
  });

  cookieState.accessToken = member.tokens.accessToken;

  const item = publishedItem(options.id, member.user.id);
  await getMemoryContentRepository().createItem(item);
  await getMemoryEpisodeRepository().saveEpisode(
    publishedEpisode(`ep-${options.id}`, item.id, options.durationSeconds),
  );
  await getMemoryWatchProgressRepository().saveProgress({
    userId: member.user.id,
    episodeId: `ep-${options.id}`,
    positionSeconds: options.positionSeconds,
    updatedAt: "2026-03-12T00:00:00.000Z",
  });

  return {
    itemId: item.id,
    itemTitle: item.title,
    positionSeconds: options.positionSeconds,
    durationSeconds: options.durationSeconds,
  };
}

async function renderHome() {
  return renderServer(HomeScreenPage({ params: Promise.resolve({ locale: "en" }) }));
}

describe("signed-in home — Continue Watching rail", () => {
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

  it("renders a resumable title with a truthful progress bar", async () => {
    const seed = await seedResumable({
      id: "item-a",
      positionSeconds: 600,
      durationSeconds: 1200,
    });

    await renderHome();

    const heading = screen.getByRole("heading", { name: "Continue Watching" });
    const rail = heading.closest("section");
    expect(rail).not.toBeNull();

    expect(within(rail as HTMLElement).getByText(seed.itemTitle)).toBeInTheDocument();
    expect(within(rail as HTMLElement).getByText("Ahsan Habib")).toBeInTheDocument();
    expect(within(rail as HTMLElement).getByRole("link", { name: new RegExp(seed.itemTitle) })).toHaveAttribute(
      "href",
      `/archive/${seed.itemId}`,
    );

    // 600 / 1200 = 50%.
    const bar = (rail as HTMLElement).querySelector('div[style*="width"]') as HTMLElement | null;
    expect(bar).not.toBeNull();
    expect(bar?.style.width).toBe("50%");
    expect(within(rail as HTMLElement).queryByText("Resume")).not.toBeInTheDocument();
  });

  it("falls back to a Resume label when the episode reports no runtime", async () => {
    const seed = await seedResumable({ id: "item-b", positionSeconds: 300 });

    await renderHome();

    const heading = screen.getByRole("heading", { name: "Continue Watching" });
    const rail = heading.closest("section") as HTMLElement;

    expect(within(rail).getByRole("link", { name: new RegExp(seed.itemTitle) })).toHaveAttribute(
      "href",
      `/archive/${seed.itemId}`,
    );
    expect(within(rail).getByText("Resume")).toBeInTheDocument();
    expect(rail.querySelector('div[style*="width"]')).toBeNull();
  });

  it("hides the rail when the member has no unfinished titles", async () => {
    const member = await provisionUser({
      email: "member-01712345678@example.com",
      phoneNumber: "01712345678",
      displayName: "Ahsan Habib",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["learner"],
    });
    cookieState.accessToken = member.tokens.accessToken;

    await renderHome();

    expect(screen.getByText("Personal Research Desk")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Continue Watching" })).not.toBeInTheDocument();
  });

  it("presents the desk as a billboard heading and rails of poster cards", async () => {
    await seedResumable({ id: "item-c", positionSeconds: 300, durationSeconds: 1200 });

    const { container } = await renderHome();

    expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
    // Each shelf is its own `section` carrying its own `h2`, so the desk reads as several labelled
    // rails rather than one blob of cards.
    const rails = container.querySelectorAll("section h2");
    expect(rails.length).toBeGreaterThanOrEqual(2);
    expect(container.querySelectorAll('a[href^="/archive/"]').length).toBeGreaterThan(0);
  });
});

describe("signed-in home — Because you watched shelf", () => {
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

  it("heads a similar-titles shelf with the most recently watched monograph", async () => {
    const seed = await seedResumable({ id: "item-a", positionSeconds: 600, durationSeconds: 1200 });
    // A distinct published monograph sharing the seed tag, so the recommender ranks it as similar.
    await getMemoryContentRepository().createItem(similarItem("item-similar"));

    await renderHome();

    const heading = screen.getByRole("heading", {
      name: `Because you watched ${seed.itemTitle}`,
    });
    const rail = heading.closest("section") as HTMLElement;

    expect(
      within(rail).getByRole("link", { name: /Entangled Sensors Over the Jamuna/ }),
    ).toHaveAttribute("href", "/archive/item-similar");
  });

  it("omits the shelf for a member who has watched nothing", async () => {
    const member = await provisionUser({
      email: "member-01712345678@example.com",
      phoneNumber: "01712345678",
      displayName: "Ahsan Habib",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["learner"],
    });
    cookieState.accessToken = member.tokens.accessToken;

    await renderHome();

    expect(screen.queryByRole("heading", { name: /Because you watched/i })).not.toBeInTheDocument();
  });
});

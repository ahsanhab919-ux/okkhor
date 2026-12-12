import { vi } from "vitest";

import EpisodePlayerPage from "@/app/(site)/[locale]/episodes/[id]/page";
import EpisodesPage from "@/app/(site)/[locale]/episodes/page";
import { createContentItem, reviewContentItem } from "@/src/modules/content/application/content-service";
import { resetContentStoreForTesting } from "@/src/modules/content/infrastructure/content-store";
import {
  getMemoryEpisodeRepository,
  resetEpisodeStoreForTesting,
} from "@/src/modules/episodes/infrastructure/episode-store";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { resetNotificationStoreForTesting } from "@/src/modules/notifications/infrastructure/notification-store";
import { resetSettingsStoreForTesting } from "@/src/modules/settings/infrastructure/settings-store";

const EPISODE_ID = "2b3c4d5e-6f70-4a81-9b02-c3d4e5f60718";
const VIDEO_URL = "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/episodes",
  redirect: (href: string) => {
    throw new Error(`NEXT_REDIRECT:${href}`);
  },
  permanentRedirect: (href: string) => {
    throw new Error(`NEXT_REDIRECT:${href}`);
  },
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

/** Seeds a published paper and a published free episode that links it, mirroring `db:seed:episode`. */
async function seedPublishedEpisode() {
  const admin = await provisionUser({
    email: "member-01712345678@example.com",
    phoneNumber: "01712345678",
    displayName: "Dr. Samira Karim",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: ["admin"],
  });

  const paper = await createContentItem(
    { id: admin.user.id, roles: admin.user.roles },
    {
      title: "Abrupt weakening of deep Atlantic circulation at the last glacial inception",
      abstract: "Pa/Th records from three North Atlantic cores show an abrupt AMOC slowdown.",
      summaryBn: "উত্তর আটলান্টিকের তিনটি কোর AMOC-এর আকস্মিক দুর্বলতা দেখায়।",
      sourceLanguage: "en",
      tags: ["oceanography", "climate"],
      sourceUrl: "https://doi.org/10.1038/s41467-025-62960-y",
      status: "submitted",
    },
  );
  await reviewContentItem({ id: admin.user.id, roles: admin.user.roles }, paper.id, {
    status: "published",
    updatedAt: paper.updatedAt,
  });

  await getMemoryEpisodeRepository().saveEpisode({
    id: EPISODE_ID,
    researchItemId: paper.id,
    title: "Why did the deep Atlantic circulation weaken 115,000 years ago?",
    narrationLanguage: "en",
    videoProvider: "url",
    videoReference: VIDEO_URL,
    durationSeconds: 15,
    accessLevel: "free",
    status: "published",
    discipline: "oceanography",
    notesEn: "The reshuffled deep circulation helps explain the delayed CO2 drop.",
    notesBn: "গভীর স্রোতের পুনর্বিন্যাস কার্বন ডাই-অক্সাইড পতনের সময়সীমা ব্যাখ্যা করে।",
    tags: ["oceanography", "climate"],
    captionTracks: [
      { language: "en", providerReference: "/captions/first-episode.en.vtt" },
      { language: "bn", providerReference: "/captions/first-episode.bn.vtt" },
    ],
    approvedBy: admin.user.id,
    publishedAt: "2026-03-12T00:00:00.000Z",
    reviewedAt: "2026-03-12T00:00:00.000Z",
    createdAt: "2026-03-12T00:00:00.000Z",
    updatedAt: "2026-03-12T00:00:00.000Z",
  });

  return { paperId: paper.id };
}

describe("retired episode routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetContentStoreForTesting();
    resetEpisodeStoreForTesting();
    resetNotificationStoreForTesting();
    resetSettingsStoreForTesting();
  });

  it("redirects the retired catalog to Watch", async () => {
    await expect(EpisodesPage({ params: Promise.resolve({ locale: "en" }) })).rejects.toThrow(
      "NEXT_REDIRECT:/en/archive",
    );
  });

  it("redirects a retired episode deep link to its archive title page", async () => {
    const { paperId } = await seedPublishedEpisode();

    await expect(
      EpisodePlayerPage({ params: Promise.resolve({ id: EPISODE_ID, locale: "en" }) }),
    ).rejects.toThrow(`NEXT_REDIRECT:/en/archive/${paperId}`);
  });

  it("redirects an unknown episode deep link to Watch", async () => {
    await expect(
      EpisodePlayerPage({
        params: Promise.resolve({ id: "00000000-0000-4000-8000-000000000000", locale: "en" }),
      }),
    ).rejects.toThrow("NEXT_REDIRECT:/en/archive");
  });
});

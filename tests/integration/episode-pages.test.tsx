import { vi } from "vitest";

import EpisodePlayerPage from "@/app/(site)/[locale]/episodes/[id]/page";
import EpisodesPage from "@/app/(site)/[locale]/episodes/page";
import { createContentItem, reviewContentItem } from "@/src/modules/content/application/content-service";
import { resetContentStoreForTesting } from "@/src/modules/content/infrastructure/content-store";
import {
  getMemoryEpisodeRepository,
  resetEpisodeStoreForTesting,
} from "@/src/modules/episodes/infrastructure/episode-store";
import {
  provisionUser,
  refreshUserSession,
} from "@/src/modules/identity/application/auth-service";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import type {
  MemberAccessClaims,
  StaffAccessClaims,
  UserRole,
} from "@/src/modules/identity/domain/auth-types";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import {
  getStaffScopeRepository,
  resetStaffScopeRepositoryForTesting,
} from "@/src/modules/identity/infrastructure/staff-scope-repository";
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

/** A staff reviewer's claims: the `content-review` scope is what `canReviewContent` reads (D5). */
function staffClaims(sub: string): StaffAccessClaims {
  return {
    sub,
    sessionId: "session-" + sub,
    aud: "staff",
    staffTier: "admin",
    scopes: ["content-review"],
    emailVerified: true,
    type: "access",
  };
}

/**
 * Provisions a real *staff* reviewer (D5: a staff account never authors, and reviews through the
 * `content-review` scope). The scope is seeded after the first mint, so `refreshUserSession`
 * reissues the token with the claim.
 */
async function registerStaff(phoneNumber: string, roles: UserRole[] = []) {
  const grant = await provisionUser({
    email: "staff-" + phoneNumber + "@example.com",
    phoneNumber,
    displayName: "Studio Reviewer",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles,
    accountKind: "staff",
    staffTier: "admin",
  });

  await getStaffScopeRepository().grantScope({
    userId: grant.user.id,
    scope: "content-review",
    grantedBy: grant.user.id,
  });

  return refreshUserSession(grant.tokens.refreshToken, {
    deviceHash: hashDeviceId(grant.deviceToken!),
  });
}

/** Seeds a published paper and a published free episode that links it, mirroring `db:seed:episode`. */
async function seedPublishedEpisode() {
  const scholar = await provisionUser({
    email: "member-01712345678@example.com",
    phoneNumber: "01712345678",
    displayName: "Dr. Samira Karim",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: ["scholar"],
  });

  const paper = await createContentItem(
    {
      id: scholar.user.id,
      roles: scholar.user.roles,
      claims: memberClaims(scholar.user.id, scholar.user.roles),
    },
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

  // D5: the scholar authors the paper; a separate staff reviewer publishes it.
  const reviewer = await registerStaff("01712345679", ["admin"]);
  await reviewContentItem(
    { id: reviewer.user.id, roles: reviewer.user.roles, claims: staffClaims(reviewer.user.id) },
    paper.id,
    {
      status: "published",
      updatedAt: paper.updatedAt,
    },
  );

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
    approvedBy: reviewer.user.id,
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
    resetStaffScopeRepositoryForTesting();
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

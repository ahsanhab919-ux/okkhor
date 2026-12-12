import React from "react";
import { fireEvent, screen } from "@testing-library/react";
import { vi } from "vitest";

import ArchiveEpisodeDetailPage from "@/app/(site)/[locale]/archive/[id]/page";
import EpisodesPage from "@/app/(site)/[locale]/archive/page";
import ArchiveDisciplinePage from "@/app/(site)/[locale]/archive/discipline/[discipline]/page";
import ArchiveTagPage from "@/app/(site)/[locale]/archive/tag/[tag]/page";
import HomeScreenPage from "@/app/(site)/[locale]/home/page";
import ScholarsDirectoryPage from "@/app/(site)/[locale]/scholars/page";
import { createContentItem, reviewContentItem } from "@/src/modules/content/application/content-service";
import { resetContentStoreForTesting } from "@/src/modules/content/infrastructure/content-store";
import {
  getMemoryEpisodeRepository,
  resetEpisodeStoreForTesting,
} from "@/src/modules/episodes/infrastructure/episode-store";
import { buildResearchBibtex } from "@/src/modules/experience/ui/consumer";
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
import { resetLibraryStoreForTesting } from "@/src/modules/library/infrastructure/library-store";
import { resetNotificationStoreForTesting } from "@/src/modules/notifications/infrastructure/notification-store";
import { resetSettingsStoreForTesting } from "@/src/modules/settings/infrastructure/settings-store";
import { renderServer } from "@/tests/support/render-server";

const state = vi.hoisted(() => ({
  accessToken: undefined as string | undefined,
  pathname: "/archive",
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (state.accessToken ? { name, value: state.accessToken } : undefined),
  }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
  useRouter: () => ({ push: vi.fn() }),
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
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

describe("Consumer Archive experience (/home, /archive, /archive/[id], /scholars)", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetContentStoreForTesting();
    resetEpisodeStoreForTesting();
    resetLibraryStoreForTesting();
    resetNotificationStoreForTesting();
    resetSettingsStoreForTesting();
    resetStaffScopeRepositoryForTesting();
    state.accessToken = undefined;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders All Episodes, Episode Detail, Scholars Directory, and Learner Home with real backend data", async () => {
    const author = await provisionUser({
      email: "member-01715550001@example.com",
      phoneNumber: "01715550001",
      displayName: "Prof. Nabila Chowdhury",
      password: "Password1",
      locale: "bn-BD",
      roles: ["scholar"],
    });
    const item = await createContentItem(
      {
        id: author.user.id,
        roles: author.user.roles,
        claims: memberClaims(author.user.id, author.user.roles),
      },
      {
        title: "Monsoon Sediment Stratigraphy",
        abstract: "High-resolution core records across the Bengal Basin.",
        summaryBn: "বঙ্গীয় অববাহিকার বর্ষাকালীন পলিস্তরের বিশ্লেষণ।",
        sourceLanguage: "en",
        tags: ["climate", "geology"],
        sourceUrl: "https://doi.org/10.1000/monsoon",
        status: "submitted",
      },
    );
    // D5: the scholar authors; a separate staff reviewer publishes the monograph.
    const reviewer = await registerStaff("01715550002");
    await reviewContentItem(
      { id: reviewer.user.id, roles: reviewer.user.roles, claims: staffClaims(reviewer.user.id) },
      item.id,
      { status: "published", updatedAt: item.updatedAt },
    );

    // 1. Public All Episodes
    state.pathname = "/archive";
    const archiveRender = await renderServer(EpisodesPage({ params: Promise.resolve({ locale: "en" }) }));
    expect(screen.getAllByText("Monsoon Sediment Stratigraphy").length).toBeGreaterThan(0);
    archiveRender.unmount();

    // 2. Public title page — video-first, with the bilingual copy behind the tabs
    state.pathname = `/archive/${item.id}`;
    const detailRender = await renderServer(
      ArchiveEpisodeDetailPage({ params: Promise.resolve({ id: item.id, locale: "en" }) }),
    );
    expect(screen.getByRole("heading", { name: "Monsoon Sediment Stratigraphy" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Paper" }));
    expect(screen.getByText(/বঙ্গীয় অববাহিকার/)).toBeInTheDocument();
    detailRender.unmount();

    // 3. Public Scholars Directory
    state.pathname = "/scholars";
    const scholarsRender = await renderServer(
      ScholarsDirectoryPage({ params: Promise.resolve({ locale: "en" }) }),
    );
    expect(screen.getByText("Scholars & Experts Directory")).toBeInTheDocument();
    expect(screen.getByText("Prof. Nabila Chowdhury")).toBeInTheDocument();
    expect(screen.getByText("1 published monographs")).toBeInTheDocument();
    scholarsRender.unmount();

    // 4. Authenticated Learner Home
    state.accessToken = author.tokens.accessToken;
    state.pathname = "/home";
    await renderServer(HomeScreenPage({ params: Promise.resolve({ locale: "en" }) }));
    expect(screen.getByText("Welcome back, Prof. Nabila Chowdhury")).toBeInTheDocument();
  });

  it("filters, searches and sorts the archive catalogue on the server", async () => {
    const scholar = await provisionUser({
      email: "member-01715550009@example.com",
      phoneNumber: "01715550009",
      displayName: "Dr. Imran Hossain",
      password: "Password1",
      locale: "bn-BD",
      roles: ["scholar"],
    });
    const author = {
      id: scholar.user.id,
      roles: scholar.user.roles,
      claims: memberClaims(scholar.user.id, scholar.user.roles),
    };
    // D5: the scholar authors both monographs; a separate staff reviewer publishes each.
    const reviewer = await registerStaff("01715550010");
    const reviewerActor = {
      id: reviewer.user.id,
      roles: reviewer.user.roles,
      claims: staffClaims(reviewer.user.id),
    };

    const monsoon = await createContentItem(author, {
      title: "Monsoon Sediment Stratigraphy",
      abstract: "High-resolution core records across the Bengal Basin.",
      summaryBn: "বঙ্গীয় অববাহিকার বর্ষাকালীন পলিস্তরের বিশ্লেষণ।",
      sourceLanguage: "en",
      tags: ["climate", "geology"],
      sourceUrl: "https://doi.org/10.1000/monsoon",
      status: "submitted",
    });
    await reviewContentItem(reviewerActor, monsoon.id, {
      status: "published",
      updatedAt: monsoon.updatedAt,
    });

    const battery = await createContentItem(author, {
      title: "Quantum Battery Chemistry",
      abstract: "Cathode intercalation kinetics in solid-state cells.",
      summaryBn: "কঠিন-অবস্থার কোষে ক্যাথোড ইন্টারক্যালেশন গতিবিদ্যা।",
      sourceLanguage: "en",
      tags: ["energy"],
      sourceUrl: "https://doi.org/10.1000/battery",
      status: "submitted",
    });
    await reviewContentItem(reviewerActor, battery.id, {
      status: "published",
      updatedAt: battery.updatedAt,
    });

    // The real catalogue attribute that drives the discipline filter lives on the published episode.
    await getMemoryEpisodeRepository().saveEpisode({
      id: "2b3c4d5e-6f70-4a81-9b02-c3d4e5f60799",
      researchItemId: monsoon.id,
      title: "Why the Bengal Basin holds a monsoon record",
      narrationLanguage: "en",
      videoProvider: "url",
      videoReference: "https://example.com/monsoon.mp4",
      durationSeconds: 600,
      accessLevel: "free",
      status: "published",
      discipline: "geology",
      notesEn: "Layered sediments trace the monsoon across millennia.",
      notesBn: "স্তরিত পলল সহস্রাব্দ জুড়ে বর্ষাকালের চিহ্ন রাখে।",
      tags: ["monsoon", "geology"],
      captionTracks: [],
      approvedBy: reviewer.user.id,
      publishedAt: "2026-03-12T00:00:00.000Z",
      reviewedAt: "2026-03-12T00:00:00.000Z",
      createdAt: "2026-03-12T00:00:00.000Z",
      updatedAt: "2026-03-12T00:00:00.000Z",
    });

    state.pathname = "/archive";

    // 1. A search query returns only the matching monograph, rendered server-side. The term lives
    // in the abstract (not the title) so the title still renders as one text node.
    const searchRender = await renderServer(
      EpisodesPage({
        params: Promise.resolve({ locale: "en" }),
        searchParams: Promise.resolve({ q: "intercalation" }),
      }),
    );
    expect(screen.getAllByText("Quantum Battery Chemistry").length).toBeGreaterThan(0);
    expect(screen.queryByText("Monsoon Sediment Stratigraphy")).toBeNull();
    searchRender.unmount();

    // 2. A tag filter returns only the monograph carrying that tag. The topic is a path facet now
    // (`/archive/tag/<tag>`), so it is the path page that owns the read (ADR-012 2b).
    const tagRender = await renderServer(
      ArchiveTagPage({ params: Promise.resolve({ tag: "energy", locale: "en" }) }),
    );
    expect(screen.getAllByText("Quantum Battery Chemistry").length).toBeGreaterThan(0);
    expect(screen.queryByText("Monsoon Sediment Stratigraphy")).toBeNull();
    tagRender.unmount();

    // 3. A discipline filter follows the item's real published episode — likewise a path facet now.
    const disciplineRender = await renderServer(
      ArchiveDisciplinePage({ params: Promise.resolve({ discipline: "geology", locale: "en" }) }),
    );
    expect(screen.getAllByText("Monsoon Sediment Stratigraphy").length).toBeGreaterThan(0);
    expect(screen.queryByText("Quantum Battery Chemistry")).toBeNull();
    disciplineRender.unmount();

    // 4. A sort change is a fresh server render over the whole (server-returned) page.
    const sortRender = await renderServer(
      EpisodesPage({
        params: Promise.resolve({ locale: "en" }),
        searchParams: Promise.resolve({ sort: "title" }),
      }),
    );
    expect(screen.getAllByText("Monsoon Sediment Stratigraphy").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Quantum Battery Chemistry").length).toBeGreaterThan(0);
    sortRender.unmount();
  });

  it("builds valid BibTeX citations", () => {
    const bib = buildResearchBibtex({
      id: "1",
      title: "Monsoon Sediment Stratigraphy",
      abstract: "Abstract",
      summaryBn: "",
      authorName: "Prof. Nabila Chowdhury",
      tags: ["climate"],
      publishedAt: "2026-11-30T00:00:00.000Z",
    });
    expect(bib).toContain("@article{");
    expect(bib).toContain("Monsoon Sediment Stratigraphy");
    expect(bib).toContain("year = {2026}");
  });
});

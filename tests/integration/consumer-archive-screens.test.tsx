import React from "react";
import { fireEvent, screen } from "@testing-library/react";
import { vi } from "vitest";

import ArchiveEpisodeDetailPage from "@/app/(okhor)/archive/[id]/page";
import EpisodesPage from "@/app/(okhor)/archive/page";
import HomeScreenPage from "@/app/(okhor)/home/page";
import ScholarsDirectoryPage from "@/app/(okhor)/scholars/page";
import { createContentItem, reviewContentItem } from "@/src/modules/content/application/content-service";
import { resetContentStoreForTesting } from "@/src/modules/content/infrastructure/content-store";
import { buildResearchBibtex } from "@/src/modules/experience/ui/consumer";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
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

describe("Consumer Archive experience (/home, /archive, /archive/[id], /scholars)", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetContentStoreForTesting();
    resetLibraryStoreForTesting();
    resetNotificationStoreForTesting();
    resetSettingsStoreForTesting();
    state.accessToken = undefined;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders All Episodes, Episode Detail, Scholars Directory, and Learner Home with real backend data", async () => {
    const admin = await provisionUser({
      email: "member-01715550001@example.com",
      phoneNumber: "01715550001",
      displayName: "Prof. Nabila Chowdhury",
      password: "Password1",
      locale: "bn-BD",
      roles: ["admin", "scholar"],
    });
    const item = await createContentItem(
      { id: admin.user.id, roles: admin.user.roles },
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
    await reviewContentItem({ id: admin.user.id, roles: admin.user.roles }, item.id, {
      status: "published",
      updatedAt: item.updatedAt,
    });

    // 1. Public All Episodes
    state.pathname = "/archive";
    const archiveRender = await renderServer(EpisodesPage({}));
    expect(screen.getAllByText("Monsoon Sediment Stratigraphy").length).toBeGreaterThan(0);
    archiveRender.unmount();

    // 2. Public title page — video-first, with the bilingual copy behind the tabs
    state.pathname = `/archive/${item.id}`;
    const detailRender = await renderServer(
      ArchiveEpisodeDetailPage({ params: Promise.resolve({ id: item.id }) }),
    );
    expect(screen.getByRole("heading", { name: "Monsoon Sediment Stratigraphy" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Paper" }));
    expect(screen.getByText(/বঙ্গীয় অববাহিকার/)).toBeInTheDocument();
    detailRender.unmount();

    // 3. Public Scholars Directory
    state.pathname = "/scholars";
    const scholarsRender = await renderServer(ScholarsDirectoryPage());
    expect(screen.getByText("Scholars & Experts Directory")).toBeInTheDocument();
    expect(screen.getByText("Prof. Nabila Chowdhury")).toBeInTheDocument();
    expect(screen.getByText("1 published monographs")).toBeInTheDocument();
    scholarsRender.unmount();

    // 4. Authenticated Learner Home
    state.accessToken = admin.tokens.accessToken;
    state.pathname = "/home";
    await renderServer(HomeScreenPage());
    expect(screen.getByText("Welcome back, Prof. Nabila Chowdhury")).toBeInTheDocument();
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

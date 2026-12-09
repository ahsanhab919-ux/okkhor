import React from "react";
import { screen } from "@testing-library/react";
import { vi } from "vitest";

import { renderServer } from "@/tests/support/render-server";

import ContentDetailPage from "@/app/(site)/[locale]/content/[id]/page";
import ContentListPage from "@/app/(site)/[locale]/content/page";
import type { ResearchItem } from "@/src/modules/content/domain/content-types";
import {
  getMemoryContentRepository,
  resetContentStoreForTesting,
} from "@/src/modules/content/infrastructure/content-store";
import { t } from "@/src/modules/experience/i18n";
import { resetLibraryStoreForTesting } from "@/src/modules/library/infrastructure/library-store";
import { resetNotificationStoreForTesting } from "@/src/modules/notifications/infrastructure/notification-store";
import { resetSettingsStoreForTesting } from "@/src/modules/settings/infrastructure/settings-store";

const cookieState = vi.hoisted(() => ({
  accessToken: undefined as string | undefined,
  locale: undefined as string | undefined,
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      if (name === "okkhor_locale") {
        return cookieState.locale ? { name, value: cookieState.locale } : undefined;
      }

      return cookieState.accessToken ? { name, value: cookieState.accessToken } : undefined;
    },
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/content/a",
  permanentRedirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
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

describe("content pages", () => {
  beforeEach(() => {
    resetContentStoreForTesting();
    resetLibraryStoreForTesting();
    resetNotificationStoreForTesting();
    resetSettingsStoreForTesting();
    cookieState.accessToken = undefined;
    cookieState.locale = undefined;
  });

  it("redirects the consolidated /content catalogue to /archive", async () => {
    await expect(
      ContentListPage({ params: Promise.resolve({ locale: "en" }), searchParams: Promise.resolve({}) }),
    ).rejects.toThrow("NEXT_REDIRECT:/en/archive");
  });

  it("forwards the old tag and cursor search params to /archive", async () => {
    await expect(
      ContentListPage({
        params: Promise.resolve({ locale: "en" }),
        searchParams: Promise.resolve({ tag: "climate", cursor: "abc" }),
      }),
    ).rejects.toThrow("NEXT_REDIRECT:/en/archive?tag=climate&cursor=abc");
  });

  it("renders title, abstract, and Bangla summary on the detail page", async () => {
    await getMemoryContentRepository().createItem(publishedItem({ id: "a" }));

    await renderServer(ContentDetailPage({ params: Promise.resolve({ id: "a", locale: "en" }) }));

    expect(screen.getByRole("heading", { name: "Sediment cores reveal rapid shifts" })).toBeInTheDocument();
    expect(screen.getByText("Abstract body")).toBeInTheDocument();
    expect(screen.getByText("বাংলা সারসংক্ষেপ নমুনা")).toBeInTheDocument();
  });

  it("offers sign-in to save for an anonymous reader on the detail page", async () => {
    await getMemoryContentRepository().createItem(publishedItem({ id: "a" }));

    await renderServer(ContentDetailPage({ params: Promise.resolve({ id: "a", locale: "en" }) }));

    expect(screen.getByRole("link", { name: /Sign in to save/i })).toBeInTheDocument();
  });

  it("renders the research item inside the okhor shell, without the legacy public top nav", async () => {
    await getMemoryContentRepository().createItem(publishedItem({ id: "a" }));

    const { container } = await renderServer(
      ContentDetailPage({ params: Promise.resolve({ id: "a", locale: "en" }) }),
    );

    expect(container.querySelector(".public-nav")).toBeNull();
    expect(screen.getByRole("heading", { name: "Sediment cores reveal rapid shifts" })).toBeInTheDocument();
  });

  it("renders the detail page's copy in Bangla for the bn locale", async () => {
    cookieState.locale = "bn";
    await getMemoryContentRepository().createItem(publishedItem({ id: "a" }));

    await renderServer(ContentDetailPage({ params: Promise.resolve({ id: "a", locale: "bn" }) }));

    expect(screen.getByRole("heading", { name: t("bn", "content.detail.overview") })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: t("en", "content.detail.overview") })).toBeNull();
  });

  it("calls notFound for an unpublished or unknown id", async () => {
    await expect(
      ContentDetailPage({ params: Promise.resolve({ id: "missing", locale: "en" }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
  });
});

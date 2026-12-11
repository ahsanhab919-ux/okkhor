import React from "react";
import { screen } from "@testing-library/react";
import { vi } from "vitest";

import SiteLayout from "@/app/(site)/[locale]/layout";
import SearchPage from "@/app/(site)/[locale]/search/page";
import TopicsPage from "@/app/(site)/[locale]/topics/page";
import { t } from "@/src/modules/experience/i18n";
import { resetCommunityStoreForTesting } from "@/src/modules/community/infrastructure/community-store";
import { resetContentStoreForTesting } from "@/src/modules/content/infrastructure/content-store";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { renderServer } from "@/tests/support/render-server";

const cookieState = vi.hoisted(() => ({ locale: undefined as string | undefined }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "okkhor_locale" && cookieState.locale ? { name, value: cookieState.locale } : undefined,
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/",
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

// The root layout pulls the Stitch typefaces through the Next font loader, which only exists under
// the Next compiler; stub it so the layout can be rendered in jsdom.
vi.mock("next/font/google", () => ({
  Manrope: () => ({ variable: "--font-manrope" }),
  Inter: () => ({ variable: "--font-inter" }),
  Hind_Siliguri: () => ({ variable: "--font-bangla-family" }),
}));

describe("locale at the render boundary", () => {
  beforeEach(() => {
    cookieState.locale = undefined;
    resetAuthStoreForTesting();
    resetContentStoreForTesting();
    resetCommunityStoreForTesting();
  });

  it("drives <html lang> from the active locale", async () => {
    const english = (await SiteLayout({
      children: null,
      params: Promise.resolve({ locale: "en" }),
    })) as React.ReactElement<{ lang?: string }>;

    expect(english.props.lang).toBe("en");

    const bangla = (await SiteLayout({
      children: null,
      params: Promise.resolve({ locale: "bn" }),
    })) as React.ReactElement<{ lang?: string }>;

    expect(bangla.props.lang).toBe("bn");
  });

  it("renders a member-facing page in Bangla for the bn locale", async () => {
    await renderServer(
      SearchPage({ params: Promise.resolve({ locale: "bn" }), searchParams: Promise.resolve({}) }),
    );

    expect(screen.getByRole("heading", { name: t("bn", "search.hero.title") })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: t("en", "search.hero.title") })).toBeNull();
  });

  it("renders the same page in English for the default locale", async () => {
    await renderServer(
      SearchPage({ params: Promise.resolve({ locale: "en" }), searchParams: Promise.resolve({}) }),
    );

    expect(screen.getByRole("heading", { name: t("en", "search.hero.title") })).toBeInTheDocument();
  });

  it("renders the topics browse page in Bangla for the bn locale", async () => {
    await renderServer(TopicsPage({ params: Promise.resolve({ locale: "bn" }) }));

    expect(screen.getByRole("heading", { name: t("bn", "marketing.topics.title") })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: t("en", "marketing.topics.title") })).toBeNull();
  });
});

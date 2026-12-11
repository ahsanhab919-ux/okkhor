import React from "react";
import { screen } from "@testing-library/react";
import { vi } from "vitest";

import RootArchiveHomePage from "@/app/(site)/[locale]/page";
import { createContentItem, reviewContentItem } from "@/src/modules/content/application/content-service";
import { resetContentStoreForTesting } from "@/src/modules/content/infrastructure/content-store";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { resetLibraryStoreForTesting } from "@/src/modules/library/infrastructure/library-store";
import { resetNotificationStoreForTesting } from "@/src/modules/notifications/infrastructure/notification-store";
import { resetSettingsStoreForTesting } from "@/src/modules/settings/infrastructure/settings-store";
import { renderServer } from "@/tests/support/render-server";

const state = vi.hoisted(() => ({
  accessToken: undefined as string | undefined,
  replace: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "okkhor_access" && state.accessToken
        ? { name, value: state.accessToken }
        : undefined,
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: state.replace, refresh: vi.fn() }),
  usePathname: () => "/",
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

describe("RootArchiveHomePage (/)", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetContentStoreForTesting();
    resetLibraryStoreForTesting();
    resetNotificationStoreForTesting();
    resetSettingsStoreForTesting();
    state.accessToken = undefined;
    state.replace.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders the new Consumer Archive experience for unauthenticated visitors", async () => {
    const admin = await provisionUser({
      email: "member-01712345678@example.com",
      phoneNumber: "01712345678",
      displayName: "Dr. Samira Karim",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["admin"],
    });
    const draft = await createContentItem(
      { id: admin.user.id, roles: admin.user.roles },
      {
        title: "The Quantum Revolution in Bengali Computation",
        abstract: "Accessible guide to quantum circuits and algorithms.",
        summaryBn: "বাংলায় কোয়ান্টাম কম্পিউটিং পরিচিতি।",
        sourceLanguage: "en",
        tags: ["quantum"],
        sourceUrl: "https://doi.org/10.1000/quantum",
        status: "submitted",
      },
    );
    await reviewContentItem({ id: admin.user.id, roles: admin.user.roles }, draft.id, {
      status: "published",
      updatedAt: draft.updatedAt,
    });

    await renderServer(RootArchiveHomePage({ params: Promise.resolve({ locale: "en" }) }));

    expect(screen.getAllByText(/The Quantum Revolution in Bengali Computation/i).length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: /Sign In/i })).toHaveAttribute("href", "/auth?next=%2Fhome");
    expect(screen.getByRole("button", { name: /Open global search/i })).toBeInTheDocument();
  });

  it("renders a viewer-free artifact for a signed-in visitor (the edge Worker owns the redirect)", async () => {
    const member = await provisionUser({
      email: "member-01799999999@example.com",
      phoneNumber: "01799999999",
      displayName: "Signed In Reader",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["learner"],
    });
    state.accessToken = member.tokens.accessToken;
    // `/` is a pure Lane B artifact: it reads no session and redirects no one. The page-edge Worker
    // makes the signed-in decision before the cache (`cacheable-public-surface.md` §7.2), so the
    // landing page renders identically whether or not a session cookie is present.
    await renderServer(RootArchiveHomePage({ params: Promise.resolve({ locale: "en" }) }));

    expect(state.replace).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /Open global search/i })).toBeInTheDocument();
  });
});

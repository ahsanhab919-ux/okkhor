import React from "react";
import { screen, waitFor } from "@testing-library/react";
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

  it("redirects signed-in members to their reading desk from the landing island", async () => {
    const member = await provisionUser({
      email: "member-01799999999@example.com",
      phoneNumber: "01799999999",
      displayName: "Signed In Reader",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["learner"],
    });
    state.accessToken = member.tokens.accessToken;
    // The signed-in redirect is the LandingRedirect island's own `/api/viewer` read (ADR-012 2c),
    // not a server redirect: the landing artifact itself is viewer-free.
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            viewer: { id: member.user.id, name: "Signed In Reader", initials: "SR", roles: ["learner"] },
            unread: 0,
            membershipActive: false,
          }),
          { status: 200 },
        ),
      ),
    );

    await renderServer(RootArchiveHomePage({ params: Promise.resolve({ locale: "en" }) }));

    await waitFor(() => expect(state.replace).toHaveBeenCalledWith("/en/home"));
  });
});

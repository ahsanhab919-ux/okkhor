import React from "react";
import { screen } from "@testing-library/react";
import { vi } from "vitest";

import RootArchiveHomePage from "@/app/(site)/[locale]/page";
import { createContentItem, reviewContentItem } from "@/src/modules/content/application/content-service";
import { resetContentStoreForTesting } from "@/src/modules/content/infrastructure/content-store";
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

describe("RootArchiveHomePage (/)", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetContentStoreForTesting();
    resetLibraryStoreForTesting();
    resetNotificationStoreForTesting();
    resetSettingsStoreForTesting();
    resetStaffScopeRepositoryForTesting();
    state.accessToken = undefined;
    state.replace.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders the new Consumer Archive experience for unauthenticated visitors", async () => {
    // D5: a single principal can never both author and review. A member-scholar authors the item;
    // a separate staff reviewer with the `content-review` scope publishes it.
    const author = await provisionUser({
      email: "member-01712345678@example.com",
      phoneNumber: "01712345678",
      displayName: "Dr. Samira Karim",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["scholar"],
    });
    const draft = await createContentItem(
      {
        id: author.user.id,
        roles: author.user.roles,
        claims: memberClaims(author.user.id, author.user.roles),
      },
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

    const reviewer = await registerStaff("01712345679");
    await reviewContentItem(
      { id: reviewer.user.id, roles: reviewer.user.roles, claims: staffClaims(reviewer.user.id) },
      draft.id,
      {
        status: "published",
        updatedAt: draft.updatedAt,
      },
    );

    await renderServer(RootArchiveHomePage({ params: Promise.resolve({ locale: "en" }) }));

    expect(screen.getAllByText(/The Quantum Revolution in Bengali Computation/i).length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: /Sign In/i })).toHaveAttribute("href", "/auth?next=%2Fhome");
    // The landing's quiet bar (no search / theme / nav affordances) still renders the shared shell.
    expect(screen.getByRole("banner")).toBeInTheDocument();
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
    expect(screen.getByRole("banner")).toBeInTheDocument();
  });
});

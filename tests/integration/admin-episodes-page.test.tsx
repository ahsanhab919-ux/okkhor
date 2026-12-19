import { screen } from "@testing-library/react";
import React from "react";
import { vi } from "vitest";

import AdminConsoleEpisodesPage from "@/app/(staff)/admin-console/episodes/page";
import AdminConsoleLayout from "@/app/(staff)/admin-console/layout";
import { createContentItem, reviewContentItem } from "@/src/modules/content/application/content-service";
import { resetContentStoreForTesting } from "@/src/modules/content/infrastructure/content-store";
import { createEpisode } from "@/src/modules/episodes/application/episode-service";
import { resetEpisodeStoreForTesting } from "@/src/modules/episodes/infrastructure/episode-store";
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
import { resetSettingsStoreForTesting } from "@/src/modules/settings/infrastructure/settings-store";
import { renderServer } from "@/tests/support/render-server";

const state = vi.hoisted(() => ({ accessToken: undefined as string | undefined }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (state.accessToken ? { name, value: state.accessToken } : undefined),
  }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin-console/episodes",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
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
 * Provisions a real *staff* reviewer (D5: a staff account never authors; it reviews through the
 * `content-review` scope). The console page still gates on the member `admin` role, so the account
 * is also granted `admin`. `provisionUser` mints the token before any scope row exists, so the
 * session is re-minted through `refreshUserSession` for the claim to carry the scope.
 */
async function registerStaff(phoneNumber: string, roles: UserRole[] = []) {
  const grant = await provisionUser({
    email: "staff-" + phoneNumber + "@example.com",
    phoneNumber,
    displayName: "Studio Reviewer",
    password: "Password1",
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

/**
 * Seeds a published source paper and an editable episode draft, mirroring the editorial workflow.
 * D5: a member-scholar authors the paper; a separate staff reviewer (member `admin` role plus the
 * `content-review` scope) publishes it and opens the draft, and its session backs the console page.
 */
async function seedDraftEpisode(): Promise<void> {
  const author = await provisionUser({
    email: "member-01718880010@example.com",
    phoneNumber: "01718880010",
    displayName: "Dr. Nusrat Rahman",
    password: "Password1",
    locale: "bn-BD",
    roles: ["scholar"],
  });

  const paper = await createContentItem(
    {
      id: author.user.id,
      roles: author.user.roles,
      claims: memberClaims(author.user.id, author.user.roles),
    },
    {
      title: "Abrupt weakening of deep Atlantic circulation at the last glacial inception",
      abstract: "Pa/Th records from three North Atlantic cores show an abrupt AMOC slowdown.",
      summaryBn: "উত্তর আটলান্টিকের তিনটি কোর AMOC-এর আকস্মিক দুর্বলতা দেখায়।",
      sourceLanguage: "en",
      tags: ["oceanography"],
      sourceUrl: "https://doi.org/10.1038/s41467-025-62960-y",
      status: "submitted",
    },
  );

  const reviewer = await registerStaff("01718880012");
  state.accessToken = reviewer.tokens.accessToken;

  await reviewContentItem(
    { id: reviewer.user.id, roles: reviewer.user.roles, claims: staffClaims(reviewer.user.id) },
    paper.id,
    {
      status: "published",
      updatedAt: paper.updatedAt,
    },
  );

  await createEpisode(
    {
      id: author.user.id,
      roles: author.user.roles,
      claims: memberClaims(author.user.id, author.user.roles),
    },
    {
      researchItemId: paper.id,
      title: "Why did the deep Atlantic circulation weaken 115,000 years ago?",
      narrationLanguage: "en",
      status: "draft",
    },
  );
}

async function signInAsLearner(): Promise<void> {
  const learner = await provisionUser({
    email: "member-01718880011@example.com",
    phoneNumber: "01718880011",
    displayName: "Curious Learner",
    password: "Password1",
    locale: "bn-BD",
    roles: ["learner"],
  });
  state.accessToken = learner.tokens.accessToken;
}

describe("admin episode studio page", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetContentStoreForTesting();
    resetEpisodeStoreForTesting();
    resetSettingsStoreForTesting();
    resetStaffScopeRepositoryForTesting();
    state.accessToken = undefined;
  });

  it("redirects an anonymous visitor to /auth/admin and a non-staff learner to /home", async () => {
    await expect(renderServer(AdminConsoleEpisodesPage())).rejects.toThrow(
      "NEXT_REDIRECT:/auth/admin?next=%2Fadmin-console%2Fepisodes",
    );

    await signInAsLearner();

    await expect(renderServer(AdminConsoleEpisodesPage())).rejects.toThrow("NEXT_REDIRECT:/home");
  });

  it("lists the editorial workspace for a staff reviewer, without an authoring affordance", async () => {
    await seedDraftEpisode();

    await renderServer(AdminConsoleLayout({ children: <AdminConsoleEpisodesPage /> }));

    expect(await screen.findByText(/Paper-backed episodes/i)).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(
      screen.getByRole("heading", { level: 1 }).closest("section")?.className,
    ).toContain("border-b");
    expect(
      screen.getByText("Why did the deep Atlantic circulation weaken 115,000 years ago?"),
    ).toBeInTheDocument();
    expect(screen.getByText("draft")).toBeInTheDocument();
    // D5: staff never author, so a staff reviewer is offered no create-draft button (spec §5.1).
    expect(screen.queryByRole("button", { name: /New episode draft/i })).not.toBeInTheDocument();
    expect(
      screen.getByText(/Abrupt weakening of deep Atlantic circulation at the last glacial inception/i),
    ).toBeInTheDocument();
  });

  it("offers an administrator the per-scholar hold-for-review control", async () => {
    await seedDraftEpisode();

    await renderServer(AdminConsoleLayout({ children: <AdminConsoleEpisodesPage /> }));

    expect(await screen.findByText("Review preferences")).toBeInTheDocument();
    // The D5 split leaves two reviewable principals in the roster (the member-scholar author and the
    // staff reviewer), so the control renders once per row; every one starts unchecked.
    const holdControls = screen.getAllByRole("checkbox", { name: /Hold for review/i });
    expect(holdControls.length).toBeGreaterThan(0);
    holdControls.forEach((control) => expect(control).not.toBeChecked());
  });
});

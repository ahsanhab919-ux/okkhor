import React from "react";
import { act, screen } from "@testing-library/react";
import { vi } from "vitest";

import AccountProfilePage from "@/app/(site)/[locale]/account/profile/page";
import AccountSecurityPage from "@/app/(site)/[locale]/account/security/page";
import MemberProfilePage from "@/app/(site)/[locale]/u/[id]/page";
import { renderServer } from "@/tests/support/render-server";
import {
  getMemoryCommunityRepository,
  resetCommunityStoreForTesting,
} from "@/src/modules/community/infrastructure/community-store";
import type { ResearchItem } from "@/src/modules/content/domain/content-types";
import {
  getMemoryContentRepository,
  resetContentStoreForTesting,
} from "@/src/modules/content/infrastructure/content-store";
import { t } from "@/src/modules/experience/i18n";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import type { AccessClaims, MemberRole, StaffTier } from "@/src/modules/identity/domain/auth-types";
import type { StaffScope } from "@/src/modules/identity/domain/staff-scopes";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { saveItem } from "@/src/modules/library/application/library-service";
import { resetLibraryStoreForTesting } from "@/src/modules/library/infrastructure/library-store";
import { resetNotificationStoreForTesting } from "@/src/modules/notifications/infrastructure/notification-store";
import { resetSettingsStoreForTesting } from "@/src/modules/settings/infrastructure/settings-store";
import {
  createMyApplication,
  decideApplication,
  saveMyApplication,
} from "@/src/modules/verification/application/verification-service";
import type { VerificationActor } from "@/src/modules/verification/domain/verification-types";
import { resetVerificationStoreForTesting } from "@/src/modules/verification/infrastructure/verification-store";

function memberClaims(sub: string, roles: MemberRole[]): AccessClaims {
  return { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "member", roles, type: "access" };
}

function staffClaims(sub: string, staffTier: StaffTier, scopes: StaffScope[]): AccessClaims {
  return { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "staff", staffTier, scopes, type: "access" };
}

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
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/account/profile",
}));

function buildItem(overrides: Partial<ResearchItem> & { id: string }): ResearchItem {
  return {
    title: "Sedentary cores reveal rapid shifts",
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

async function signInAs(email = "ahsan.habib@example.com"): Promise<string> {
  const result = await provisionUser({
    phoneNumber: "01712345678",
    displayName: "Ahsan Habib",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: ["learner"],
    email,
  });

  cookieState.accessToken = result.tokens.accessToken;

  return result.user.id;
}

describe("member profile pages", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetContentStoreForTesting();
    resetCommunityStoreForTesting();
    resetLibraryStoreForTesting();
    resetNotificationStoreForTesting();
    resetSettingsStoreForTesting();
    resetVerificationStoreForTesting();
    cookieState.accessToken = undefined;
    cookieState.locale = undefined;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("redirects an anonymous visitor from the owner profile to sign-in", async () => {
    await expect(AccountProfilePage({ params: Promise.resolve({ locale: "en" }) })).rejects.toThrow(
      "NEXT_REDIRECT:/auth?next=%2Faccount%2Fprofile",
    );
  });

  it("shows the owner their hero, stats, editor, items, and threads — but no contact forms", async () => {
    const memberId = await signInAs();
    const content = getMemoryContentRepository();

    await content.createItem(buildItem({ id: "published", authorId: memberId }));
    await content.createItem(buildItem({ id: "draft", authorId: memberId, status: "draft" }));
    await content.createItem(buildItem({ id: "theirs", authorId: "u-other", title: "Another member's item" }));
    await getMemoryCommunityRepository().createThread({
      id: "t1",
      authorId: memberId,
      title: "My thread",
      body: "A discussion body",
      category: "General",
      createdAt: "2026-03-01T00:00:00.000Z",
      updatedAt: "2026-03-01T00:00:00.000Z",
      moderationState: "visible",
      locked: false,
    });
    await saveItem({ id: memberId, roles: ["learner"] }, { itemId: "published" });

    await act(async () => {
      await renderServer(AccountProfilePage({ params: Promise.resolve({ locale: "en" }) }));
    });

    // Hero: display name, member-since, and the owner-only locale line.
    expect(screen.getByRole("heading", { name: "Ahsan Habib" })).toBeInTheDocument();
    expect(screen.getByText(/Member since \d{4}-\d{2}-\d{2}/)).toBeInTheDocument();
    expect(screen.getByText("Language: bn-BD")).toBeInTheDocument();

    // Stats strip: saved / authored / threads.
    expect(screen.getByText("Saved")).toBeInTheDocument();
    expect(screen.getByText("Research items")).toBeInTheDocument();
    expect(screen.getByText("Threads")).toBeInTheDocument();

    // The reading-list deep link and the authored items (drafts flagged, Studio-linked).
    expect(screen.getByRole("link", { name: /1 saved item/i })).toHaveAttribute("href", "/library");
    expect(screen.getByText("Draft")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open in Studio/i })).toHaveAttribute("href", "/studio/draft");
    expect(screen.getByRole("link", { name: /My thread/i })).toHaveAttribute("href", "/community/t1");

    // Another member's item is never shown on this profile.
    expect(screen.queryByText("Another member's item")).not.toBeInTheDocument();

    // Contact (email/phone) management moved to `/account/security`; it is not on the profile page.
    expect(screen.queryByLabelText(/Email address/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Mobile number/i)).not.toBeInTheDocument();
  });

  it("shows an empty authored state for a member with no items or threads", async () => {
    await signInAs();

    await act(async () => {
      await renderServer(AccountProfilePage({ params: Promise.resolve({ locale: "en" }) }));
    });

    expect(screen.getByText(/You have not authored any research items/i)).toBeInTheDocument();
    expect(screen.getByText(/You have not started a thread/i)).toBeInTheDocument();
  });

  it("redirects an anonymous visitor from security to sign-in", async () => {
    await expect(AccountSecurityPage({ params: Promise.resolve({ locale: "en" }) })).rejects.toThrow(
      "NEXT_REDIRECT:/auth?next=%2Faccount%2Fsecurity",
    );
  });

  it("hosts the sign-in & contact forms with the member's email on the security page", async () => {
    await signInAs("member@example.com");

    await renderServer(AccountSecurityPage({ params: Promise.resolve({ locale: "en" }) }));

    // The security workbench still renders above the moved contact section.
    expect(screen.getByText("Active sessions")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Email & phone" })).toBeInTheDocument();
    expect(screen.getByText("Sign-in & contact")).toBeInTheDocument();
    expect(screen.getByLabelText(/Email address/i)).toHaveValue("member@example.com");
    expect(screen.getByLabelText(/Mobile number/i)).toBeInTheDocument();
  });

  it("renders a public footprint to an anonymous visitor with a sign-in prompt for threads", async () => {
    const { user } = await provisionUser({
      email: "member-01712345678@example.com",
      phoneNumber: "01712345678",
      displayName: "Ahsan Habib",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["learner"],
    });

    await getMemoryContentRepository().createItem(buildItem({ id: "published", authorId: user.id }));
    await getMemoryCommunityRepository().createThread({
      id: "t1",
      authorId: user.id,
      title: "My thread",
      body: "A discussion body",
      category: "General",
      createdAt: "2026-03-01T00:00:00.000Z",
      updatedAt: "2026-03-01T00:00:00.000Z",
      moderationState: "visible",
      locked: false,
    });
    // The members-only thread list is a client island now; an anonymous caller gets a 401.
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 401 })));

    await act(async () => {
      await renderServer(MemberProfilePage({ params: Promise.resolve({ id: user.id, locale: "en" }) }));
    });

    expect(screen.getByRole("heading", { name: "Ahsan Habib" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Read the summary/i })).toHaveAttribute("href", "/content/published");
    expect(screen.queryByRole("link", { name: /My thread/i })).not.toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /^Sign in$/ })).toHaveAttribute(
      "href",
      `/auth?next=${encodeURIComponent(`/u/${user.id}`)}`,
    );
  });

  it("shows a signed-in viewer the member's threads", async () => {
    const viewerId = await signInAs();

    await getMemoryCommunityRepository().createThread({
      id: "t1",
      authorId: viewerId,
      title: "My thread",
      body: "A discussion body",
      category: "General",
      createdAt: "2026-03-01T00:00:00.000Z",
      updatedAt: "2026-03-01T00:00:00.000Z",
      moderationState: "visible",
      locked: false,
    });
    // The island fetches the member's threads; seed the response the endpoint returns.
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            threads: [
              {
                id: "t1",
                authorId: viewerId,
                title: "My thread",
                body: "A discussion body",
                category: "General",
                createdAt: "2026-03-01T00:00:00.000Z",
                updatedAt: "2026-03-01T00:00:00.000Z",
                moderationState: "visible",
                locked: false,
                replyCount: 0,
                score: 0,
              },
            ],
          }),
          { status: 200 },
        ),
      ),
    );

    await renderServer(MemberProfilePage({ params: Promise.resolve({ id: viewerId, locale: "en" }) }));

    expect(await screen.findByRole("link", { name: /My thread/i })).toHaveAttribute("href", "/community/t1");
  });

  it("renders the public profile inside the okhor shell, without the legacy public top nav", async () => {
    const { user } = await provisionUser({
      phoneNumber: "01712345678",
      displayName: "Ahsan Habib",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["learner"],
      email: "member@example.com",
    });

    const { container } = await renderServer(MemberProfilePage({ params: Promise.resolve({ id: user.id, locale: "en" }) }));

    expect(container.querySelector(".public-nav")).toBeNull();
    expect(screen.getByRole("heading", { name: "Ahsan Habib" })).toBeInTheDocument();
  });

  it("renders the public profile's copy in Bangla for the bn locale", async () => {
    const { user } = await provisionUser({
      phoneNumber: "01712345678",
      displayName: "Ahsan Habib",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["learner"],
      email: "member@example.com",
    });
    cookieState.locale = "bn";

    await renderServer(MemberProfilePage({ params: Promise.resolve({ id: user.id, locale: "bn" }) }));

    expect(screen.getByRole("heading", { name: t("bn", "identity.profile.researchItemsTitle") })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: t("en", "identity.profile.researchItemsTitle") })).toBeNull();
  });

  it("calls notFound for an unknown member", async () => {
    await expect(
      MemberProfilePage({ params: Promise.resolve({ id: "missing", locale: "en" }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("never renders a member's email on their public profile", async () => {
    const { user } = await provisionUser({
      phoneNumber: "01712345678",
      displayName: "Ahsan Habib",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["learner"],
      email: "member@example.com",
    });

    await act(async () => {
      await renderServer(MemberProfilePage({ params: Promise.resolve({ id: user.id, locale: "en" }) }));
    });

    expect(screen.getByRole("heading", { name: "Ahsan Habib" })).toBeInTheDocument();
    expect(screen.queryByText("member@example.com")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Email address/i)).not.toBeInTheDocument();
  });

  it("shows the approved scholar badge and degrees on the public profile, and never the locale", async () => {
    const { user } = await provisionUser({
      email: "nadia.islam@example.com",
      phoneNumber: "01712345678",
      displayName: "Dr. Nadia Islam",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["learner"],
    });
    const applicant: VerificationActor = {
      id: user.id,
      roles: ["learner"],
      claims: memberClaims(user.id, ["learner"]),
    };

    const created = await createMyApplication(applicant, {
      displayName: "Dr. Nadia Islam",
      degrees: [{ degreeType: "PhD", institution: "University of Dhaka", year: "2018" }],
      affiliations: [{ role: "Associate Professor", organization: "CRMH", since: "2021" }],
      portfolio: "Archive Cities of the Bay (2024)",
      specializations: ["history of science"],
      languages: ["bn", "en"],
    });
    const submitted = await saveMyApplication(applicant, {
      status: "submitted",
      updatedAt: created.updatedAt,
    });
    await decideApplication(
      { id: "u-admin", roles: [], claims: staffClaims("u-admin", "admin", ["scholar-review"]) },
      submitted.id,
      { status: "approved" },
    );

    await act(async () => {
      await renderServer(MemberProfilePage({ params: Promise.resolve({ id: user.id, locale: "en" }) }));
    });

    expect(screen.getByRole("heading", { name: "Dr. Nadia Islam" })).toBeInTheDocument();
    expect(screen.getByText("Verified scholar")).toBeInTheDocument();
    expect(screen.getByText("PhD · University of Dhaka · 2018")).toBeInTheDocument();
    // The locale is owner-only, so an anonymous public visitor never sees it.
    expect(screen.queryByText(/Language:/)).not.toBeInTheDocument();
  });
});

import React from "react";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";

import ScholarOsLayout from "@/app/(staff)/scholar-os/layout";
import PermissionsScreenPage from "@/app/(staff)/scholar-os/permissions/page";
import RepositoryScreenPage from "@/app/(staff)/scholar-os/repository/page";
import RevenueScreenPage from "@/app/(staff)/scholar-os/revenue/page";
import WalletScreenPage from "@/app/(staff)/scholar-os/wallet/page";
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
import { resetMediaRepositoryForTesting } from "@/src/modules/media/infrastructure/media-repository";
import { resetNotificationStoreForTesting } from "@/src/modules/notifications/infrastructure/notification-store";
import { recordRevenueEntry, setRevenueEntryStatus } from "@/src/modules/payments/application/payment-service";
import { resetRevenueStoreForTesting } from "@/src/modules/payments/infrastructure/payment-store";
import { resetSettingsStoreForTesting } from "@/src/modules/settings/infrastructure/settings-store";
import { resetVerificationStoreForTesting } from "@/src/modules/verification/infrastructure/verification-store";
import { renderServer } from "@/tests/support/render-server";

const state = vi.hoisted(() => ({
  accessToken: undefined as string | undefined,
  pathname: "/scholar-os/repository",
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

/** A staff principal's claims. Defaults to the `content-review` scope `canReviewContent` reads (D5). */
function staffClaims(
  sub: string,
  scopes: StaffAccessClaims["scopes"] = ["content-review"],
): StaffAccessClaims {
  return {
    sub,
    sessionId: "session-" + sub,
    aud: "staff",
    staffTier: "admin",
    scopes,
    emailVerified: true,
    type: "access",
  };
}

/**
 * Provisions a real *staff* principal (D5: a staff account can never author, and reviews through the
 * `content-review` scope). The scope is seeded after the first mint, so `refreshUserSession` reissues
 * the token with the claim. A staff account carries no member role: `roles` defaults to empty.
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

describe("Scholar OS wired screens (Repository, Revenue, Wallet, Permissions)", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetContentStoreForTesting();
    resetMediaRepositoryForTesting();
    resetNotificationStoreForTesting();
    resetRevenueStoreForTesting();
    resetSettingsStoreForTesting();
    resetStaffScopeRepositoryForTesting();
    resetVerificationStoreForTesting();
    state.accessToken = undefined;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("renders real authored manuscripts in Repository and submits drafts via PATCH", async () => {
    const auth = await provisionUser({
      email: "member-01712345678@example.com",
      phoneNumber: "01712345678",
      displayName: "Dr. Tariq Hasan",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["scholar"],
    });
    state.accessToken = auth.tokens.accessToken;
    state.pathname = "/scholar-os/repository";

    const item = await createContentItem(
      {
        id: auth.user.id,
        roles: auth.user.roles,
        claims: memberClaims(auth.user.id, auth.user.roles),
      },
      {
        title: "Bengali Epigraphy Survey",
        abstract: "Field survey of medieval inscriptions.",
        summaryBn: "মধ্যযুগীয় শিলালিপির জরিপ।",
        sourceLanguage: "en",
        tags: ["history"],
        status: "draft",
      },
    );

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ item: { ...item, status: "submitted" } }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await renderServer(ScholarOsLayout({ children: <RepositoryScreenPage /> }));

    expect(screen.getByText("Repository Management")).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 }).closest("section")?.className).toContain(
      "border-b",
    );
    expect(screen.getByText("Bengali Epigraphy Survey")).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    });

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        `/api/content/items/${item.id}`,
        expect.objectContaining({ method: "PATCH", credentials: "include" }),
      );
    });
  });

  it("renders real settled/pending BDT balances and published works in Revenue & Wallet", async () => {
    const scholar = await provisionUser({
      email: "member-01711111111@example.com",
      phoneNumber: "01711111111",
      displayName: "Admin Lead",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["scholar"],
    });
    state.accessToken = scholar.tokens.accessToken;

    const created = await createContentItem(
      {
        id: scholar.user.id,
        roles: scholar.user.roles,
        claims: memberClaims(scholar.user.id, scholar.user.roles),
      },
      {
        title: "Delta Hydrology Atlas",
        abstract: "Published hydrology monograph.",
        summaryBn: "ব-দ্বীপ জলবিজ্ঞান অ্যাটলাস।",
        sourceLanguage: "en",
        tags: ["climate"],
        sourceUrl: "https://doi.org/10.1000/hydrology",
        status: "submitted",
      },
    );

    // D5: the scholar authors the monograph; a separate staff reviewer publishes it.
    const reviewer = await registerStaff("01711111112");
    await reviewContentItem(
      { id: reviewer.user.id, roles: reviewer.user.roles, claims: staffClaims(reviewer.user.id) },
      created.id,
      { status: "published", updatedAt: created.updatedAt },
    );

    // A staff administrator books the revenue, attributed to the scholar's channel so the
    // scholar-scoped Wallet read resolves it.
    const paymentActor = {
      id: reviewer.user.id,
      roles: reviewer.user.roles,
      claims: staffClaims(reviewer.user.id, ["finance"]),
    };
    const settled = await recordRevenueEntry(paymentActor, {
      label: "Dhaka University License",
      source: "licensing",
      amount: 15000,
      attributedScholarId: scholar.user.id,
    });
    await setRevenueEntryStatus(paymentActor, { id: settled.id, status: "settled" });
    await recordRevenueEntry(paymentActor, {
      label: "Pending Pro Cohort",
      source: "subscription",
      amount: 4500,
      attributedScholarId: scholar.user.id,
    });

    state.pathname = "/scholar-os/revenue";
    const { unmount } = await renderServer(ScholarOsLayout({ children: <RevenueScreenPage /> }));

    expect(screen.getByText("Monetization Command Center")).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 }).closest("section")?.className).toContain(
      "border-b",
    );
    // Task 13 zeroed the revenue totals: the page now shows only the scholar's published portfolio.
    expect(screen.getByText("৳0")).toBeInTheDocument();
    expect(screen.getByText("Delta Hydrology Atlas")).toBeInTheDocument();
    unmount();

    state.pathname = "/scholar-os/wallet";
    const createObjectURL = vi.fn(() => "blob:wallet");
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    await renderServer(ScholarOsLayout({ children: <WalletScreenPage /> }));

    expect(screen.getByRole("heading", { name: "Wallet & Payouts" })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 }).closest("section")?.className).toContain(
      "border-b",
    );
    expect(screen.getByText("Dhaka University License")).toBeInTheDocument();
    expect(screen.getByText("Pending Pro Cohort")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Export CSV/ }));
    expect(createObjectURL).toHaveBeenCalled();
  });

  it("renders real roles, active session count, and capability matrix in Permissions", async () => {
    const auth = await provisionUser({
      email: "member-01722222222@example.com",
      phoneNumber: "01722222222",
      displayName: "Dr. Farhana Rahman",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["scholar"],
    });
    state.accessToken = auth.tokens.accessToken;
    state.pathname = "/scholar-os/permissions";

    await renderServer(ScholarOsLayout({ children: <PermissionsScreenPage /> }));

    expect(screen.getByText("Permissions & Security")).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 }).closest("section")?.className).toContain(
      "border-b",
    );
    expect(screen.getByText("1 active device session(s)")).toBeInTheDocument();
    expect(screen.getByText("Platform Capability Matrix")).toBeInTheDocument();
  });
});

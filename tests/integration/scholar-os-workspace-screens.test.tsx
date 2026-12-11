import React from "react";
import { fireEvent, screen } from "@testing-library/react";
import { vi } from "vitest";

import ScholarOsLayout from "@/app/(staff)/scholar-os/layout";
import PermissionsScreenPage from "@/app/(staff)/scholar-os/permissions/page";
import RepositoryScreenPage from "@/app/(staff)/scholar-os/repository/page";
import RevenueScreenPage from "@/app/(staff)/scholar-os/revenue/page";
import WalletScreenPage from "@/app/(staff)/scholar-os/wallet/page";
import { createContentItem, reviewContentItem } from "@/src/modules/content/application/content-service";
import { resetContentStoreForTesting } from "@/src/modules/content/infrastructure/content-store";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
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

describe("Scholar OS wired screens (Repository, Revenue, Wallet, Permissions)", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetContentStoreForTesting();
    resetMediaRepositoryForTesting();
    resetNotificationStoreForTesting();
    resetRevenueStoreForTesting();
    resetSettingsStoreForTesting();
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
      { id: auth.user.id, roles: auth.user.roles },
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
    expect(screen.getByText("Bengali Epigraphy Survey")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Submit" }));

    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        `/api/content/items/${item.id}`,
        expect.objectContaining({ method: "PATCH", credentials: "include" }),
      );
    });
  });

  it("renders real settled/pending BDT balances and published works in Revenue & Wallet", async () => {
    const admin = await provisionUser({
      email: "member-01711111111@example.com",
      phoneNumber: "01711111111",
      displayName: "Admin Lead",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["admin"],
    });
    state.accessToken = admin.tokens.accessToken;

    const created = await createContentItem(
      { id: admin.user.id, roles: admin.user.roles },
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
    await reviewContentItem({ id: admin.user.id, roles: admin.user.roles }, created.id, {
      status: "published",
      updatedAt: created.updatedAt,
    });

    const settled = await recordRevenueEntry(
      { id: admin.user.id, roles: admin.user.roles },
      { label: "Dhaka University License", source: "licensing", amount: 15000 },
    );
    await setRevenueEntryStatus(
      { id: admin.user.id, roles: admin.user.roles },
      { id: settled.id, status: "settled" },
    );
    await recordRevenueEntry(
      { id: admin.user.id, roles: admin.user.roles },
      { label: "Pending Pro Cohort", source: "subscription", amount: 4500 },
    );

    state.pathname = "/scholar-os/revenue";
    const { unmount } = await renderServer(ScholarOsLayout({ children: <RevenueScreenPage /> }));

    expect(screen.getByText("Monetization Command Center")).toBeInTheDocument();
    expect(screen.getByText("৳15,000")).toBeInTheDocument();
    expect(screen.getByText("Delta Hydrology Atlas")).toBeInTheDocument();
    unmount();

    state.pathname = "/scholar-os/wallet";
    const createObjectURL = vi.fn(() => "blob:wallet");
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    await renderServer(ScholarOsLayout({ children: <WalletScreenPage /> }));

    expect(screen.getByRole("heading", { name: "Wallet & Payouts" })).toBeInTheDocument();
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
    expect(screen.getByText("1 active device session(s)")).toBeInTheDocument();
    expect(screen.getByText("Platform Capability Matrix")).toBeInTheDocument();
  });
});

import React from "react";
import { screen } from "@testing-library/react";
import { vi } from "vitest";

import AdminConsoleAnalyticsPage from "@/app/(staff)/admin-console/analytics/page";
import AdminConsoleCommunicationsPage from "@/app/(staff)/admin-console/communications/page";
import AdminConsoleContentPage from "@/app/(staff)/admin-console/content/page";
import AdminConsoleLayout from "@/app/(staff)/admin-console/layout";
import AdminConsoleOverviewPage from "@/app/(staff)/admin-console/page";
import AdminConsolePaymentsPage from "@/app/(staff)/admin-console/payments/page";
import AdminConsolePermissionsPage from "@/app/(staff)/admin-console/permissions/page";
import AdminConsoleScholarsPage from "@/app/(staff)/admin-console/scholars/page";
import AdminConsoleSettingsPage from "@/app/(staff)/admin-console/settings/page";
import AdminConsoleTasksPage from "@/app/(staff)/admin-console/tasks/page";
import AdminConsoleUploadPage from "@/app/(staff)/admin-console/upload/page";
import AdminConsoleUsersPage from "@/app/(staff)/admin-console/users/page";
import { provisionUser, refreshUserSession } from "@/src/modules/identity/application/auth-service";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import type { AccessClaims, StaffTier } from "@/src/modules/identity/domain/auth-types";
import type { StaffScope } from "@/src/modules/identity/domain/staff-scopes";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import {
  getStaffScopeRepository,
  resetStaffScopeRepositoryForTesting,
} from "@/src/modules/identity/infrastructure/staff-scope-repository";
import { resetSettingsStoreForTesting } from "@/src/modules/settings/infrastructure/settings-store";
import { createAdminTask } from "@/src/modules/tasks/application/task-service";
import { resetTaskStoreForTesting } from "@/src/modules/tasks/infrastructure/task-store";
import { renderServer } from "@/tests/support/render-server";

const state = vi.hoisted(() => ({
  accessToken: undefined as string | undefined,
  pathname: "/admin-console",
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

/** The union of every area scope the Admin Console screens guard on (Task 15, spec §6.1). */
const ALL_CONSOLE_SCOPES: StaffScope[] = [
  "scholar-review",
  "content-review",
  "moderation",
  "media-manager",
  "finance",
  "task-manager",
  "community-manager",
  "curriculum-editor",
  "membership-admin",
  "communications",
  "analytics-viewer",
  "settings-admin",
  "audit-viewer",
];

/**
 * A staff principal holding `scopes`. `provisionUser` mints the token before any grant row exists,
 * so the session is re-minted through `refreshUserSession` for the claims to carry the scopes the
 * console screens now read (spec §6.1, §8). `tier` defaults to a scoped `admin`; the staff-management
 * screens (`/users`, `/permissions`) additionally require the `owner` tier (spec §6.4).
 */
async function staffWithScopes(
  scopes: StaffScope[],
  phoneNumber: string,
  tier: StaffTier = "admin",
): Promise<{ id: string; accessToken: string; claims: AccessClaims }> {
  const grant = await provisionUser({
    email: "staff-" + phoneNumber + "@example.com",
    phoneNumber,
    displayName: "Chief Governance Admin",
    password: "Password1",
    locale: "bn-BD",
    roles: [],
    accountKind: "staff",
    staffTier: tier,
  });

  const repository = getStaffScopeRepository();
  for (const scope of scopes) {
    await repository.grantScope({ userId: grant.user.id, scope, grantedBy: grant.user.id });
  }

  const refreshed = await refreshUserSession(grant.tokens.refreshToken, {
    deviceHash: hashDeviceId(grant.deviceToken!),
  });

  const claims: AccessClaims = {
    sub: grant.user.id,
    sessionId: "s-" + grant.user.id,
    emailVerified: true,
    aud: "staff",
    staffTier: tier,
    scopes,
    type: "access",
  };

  return { id: grant.user.id, accessToken: refreshed.tokens.accessToken, claims };
}

describe("Unified Admin Console (/admin-console/*)", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetStaffScopeRepositoryForTesting();
    resetSettingsStoreForTesting();
    resetTaskStoreForTesting();
    state.accessToken = undefined;
    state.pathname = "/admin-console";
  });

  it("redirects anonymous visitors, and sends a member to /home (Task 12's staff gate)", async () => {
    await expect(AdminConsoleLayout({ children: <p>Admin Body</p> })).rejects.toThrow(
      "NEXT_REDIRECT:/auth/admin?next=%2Fadmin-console",
    );

    const scholar = await provisionUser({
      email: "member-01718880001@example.com",
      phoneNumber: "01718880001",
      displayName: "Scholar Only",
      password: "Password1",
      locale: "bn-BD",
      roles: ["scholar"],
    });
    state.accessToken = scholar.tokens.accessToken;

    await expect(AdminConsoleLayout({ children: <p>Admin Body</p> })).rejects.toThrow(
      "NEXT_REDIRECT:/home",
    );
  });

  it("renders all 11 Admin Console screens for an authenticated administrator", async () => {
    // The users and permissions screens are the owner-only staff-management surfaces (spec §6.4), so
    // the principal that walks all 11 areas is the owner.
    const admin = await staffWithScopes(ALL_CONSOLE_SCOPES, "01718880002", "owner");
    state.accessToken = admin.accessToken;

    await createAdminTask(
      { id: admin.id, roles: [], claims: admin.claims },
      { title: "Prepare Ramadan load profile", priority: "urgent" },
    );

    const screens = [
      { path: "/admin-console", node: <AdminConsoleOverviewPage />, heading: "Admin Overview" },
      { path: "/admin-console/users", node: <AdminConsoleUsersPage />, heading: "User Management" },
      { path: "/admin-console/scholars", node: <AdminConsoleScholarsPage />, heading: "Scholar Verification Queue" },
      { path: "/admin-console/content", node: <AdminConsoleContentPage />, heading: "Content Review & Publishing" },
      { path: "/admin-console/upload", node: <AdminConsoleUploadPage />, heading: "Bulk Media Upload" },
      { path: "/admin-console/payments", node: <AdminConsolePaymentsPage />, heading: "Payments & Revenue Ledger" },
      { path: "/admin-console/analytics", node: <AdminConsoleAnalyticsPage />, heading: "Platform Analytics" },
      { path: "/admin-console/communications", node: <AdminConsoleCommunicationsPage />, heading: "Platform Communications" },
      { path: "/admin-console/tasks", node: <AdminConsoleTasksPage />, heading: "Task Delegation" },
      { path: "/admin-console/permissions", node: <AdminConsolePermissionsPage />, heading: "Permissions & RBAC Policy" },
      { path: "/admin-console/settings", node: <AdminConsoleSettingsPage />, heading: "System Settings & Operational Readiness" },
    ];

    for (const entry of screens) {
      state.pathname = entry.path;
      const view = await renderServer(AdminConsoleLayout({ children: entry.node }));
      expect(screen.getByRole("heading", { name: entry.heading })).toBeInTheDocument();
      expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
      expect(
        screen.getByRole("heading", { level: 1 }).closest("section")?.className,
      ).toContain("border-b");
      if (entry.path === "/admin-console/tasks") {
        expect(screen.getByText("Prepare Ramadan load profile")).toBeInTheDocument();
      }
      view.unmount();
    }
  });

  it("admits a zero-scope staff member to the console root, and redirects them away from a scoped area", async () => {
    const staff = await staffWithScopes([], "01718880003");
    state.accessToken = staff.accessToken;

    // Spec §8: an admin with zero scopes lands on an empty console — not an error.
    state.pathname = "/admin-console";
    const overview = await renderServer(AdminConsoleLayout({ children: <AdminConsoleOverviewPage /> }));
    expect(screen.getByRole("heading", { name: "Admin Overview" })).toBeInTheDocument();
    overview.unmount();

    // Every other console page is one area, so a missing scope sends them back to the root.
    state.pathname = "/admin-console/settings";
    await expect(
      renderServer(AdminConsoleLayout({ children: <AdminConsoleSettingsPage /> })),
    ).rejects.toThrow("NEXT_REDIRECT:/admin-console");

    // P1-8: missing scope on /upload and /permissions also redirects to /admin-console (not /auth).
    await expect(AdminConsoleUploadPage()).rejects.toThrow("NEXT_REDIRECT:/admin-console");
    await expect(AdminConsolePermissionsPage()).rejects.toThrow("NEXT_REDIRECT:/admin-console");
  });

  it("removes dead-end /scholar-os and /profile links and renders a Sign out button in AdminConsoleShell (P2-8)", async () => {
    const admin = await staffWithScopes([], "01718880004");
    state.accessToken = admin.accessToken;

    const view = await renderServer(AdminConsoleLayout({ children: <AdminConsoleOverviewPage /> }));
    expect(screen.queryByRole("link", { name: /Scholar OS/i })).not.toBeInTheDocument();
    const links = screen.getAllByRole("link");
    expect(links.some((el) => el.getAttribute("href") === "/profile")).toBe(false);
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
    view.unmount();
  });
});

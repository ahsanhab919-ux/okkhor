import React from "react";
import { screen } from "@testing-library/react";
import { vi } from "vitest";

import AdminConsoleAnalyticsPage from "@/app/(okhor)/admin-console/analytics/page";
import AdminConsoleCommunicationsPage from "@/app/(okhor)/admin-console/communications/page";
import AdminConsoleContentPage from "@/app/(okhor)/admin-console/content/page";
import AdminConsoleLayout from "@/app/(okhor)/admin-console/layout";
import AdminConsoleOverviewPage from "@/app/(okhor)/admin-console/page";
import AdminConsolePaymentsPage from "@/app/(okhor)/admin-console/payments/page";
import AdminConsolePermissionsPage from "@/app/(okhor)/admin-console/permissions/page";
import AdminConsoleScholarsPage from "@/app/(okhor)/admin-console/scholars/page";
import AdminConsoleSettingsPage from "@/app/(okhor)/admin-console/settings/page";
import AdminConsoleTasksPage from "@/app/(okhor)/admin-console/tasks/page";
import AdminConsoleUploadPage from "@/app/(okhor)/admin-console/upload/page";
import AdminConsoleUsersPage from "@/app/(okhor)/admin-console/users/page";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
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

describe("Unified Admin Console (/admin-console/*)", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetSettingsStoreForTesting();
    resetTaskStoreForTesting();
    state.accessToken = undefined;
    state.pathname = "/admin-console";
  });

  it("redirects anonymous visitors and blocks non-admin users", async () => {
    await expect(AdminConsoleLayout({ children: <p>Admin Body</p> })).rejects.toThrow(
      "NEXT_REDIRECT:/auth?next=%2Fadmin-console",
    );

    const scholar = await provisionUser({
      phoneNumber: "01718880001",
      displayName: "Scholar Only",
      password: "Password1",
      locale: "bn-BD",
      roles: ["scholar"],
    });
    state.accessToken = scholar.tokens.accessToken;

    await renderServer(AdminConsoleLayout({ children: <p>Admin Body</p> }));
    expect(screen.getByText("Administrator access required")).toBeInTheDocument();
    expect(screen.queryByText("Admin Body")).not.toBeInTheDocument();
  });

  it("renders all 11 Admin Console screens for an authenticated administrator", async () => {
    const admin = await provisionUser({
      phoneNumber: "01718880002",
      displayName: "Chief Governance Admin",
      password: "Password1",
      locale: "bn-BD",
      roles: ["admin"],
    });
    state.accessToken = admin.tokens.accessToken;

    await createAdminTask(
      { id: admin.user.id, roles: admin.user.roles },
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
      if (entry.path === "/admin-console/tasks") {
        expect(screen.getByText("Prepare Ramadan load profile")).toBeInTheDocument();
      }
      view.unmount();
    }
  });
});

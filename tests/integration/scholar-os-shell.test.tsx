import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";

import ScholarOsLayout from "@/app/(staff)/scholar-os/layout";
import {
  SCHOLAR_OS_SCREENS,
  SCHOLAR_OS_SCREEN_ICONS,
  SCHOLAR_OS_SIDEBAR_ICON,
  ScholarOsShell,
  type ScholarOsNavItem,
  type ScholarOsShellLabels,
  type ScholarOsTab,
} from "@/src/modules/experience/ui/scholar-os";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { resetNotificationStoreForTesting } from "@/src/modules/notifications/infrastructure/notification-store";
import { resetSettingsStoreForTesting } from "@/src/modules/settings/infrastructure/settings-store";
import { renderServer } from "@/tests/support/render-server";

const state = vi.hoisted(() => ({
  accessToken: undefined as string | undefined,
  pathname: "/scholar-os/analytics",
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (state.accessToken ? { name, value: state.accessToken } : undefined),
  }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

const LABELS = {
  analytics: "Analytics",
  "creator-studio": "Content Studio",
  repository: "Research Vault",
  revenue: "Revenue",
  wallet: "Wallet & Payouts",
  permissions: "Permissions",
};

const NAV_ITEMS: ScholarOsNavItem[] = SCHOLAR_OS_SCREENS.map((screen) => ({
  screen,
  href: `/scholar-os/${screen}`,
  label: LABELS[screen],
  shortLabel: LABELS[screen],
  icon: SCHOLAR_OS_SCREEN_ICONS[screen],
}));

const TABS: ScholarOsTab[] = SCHOLAR_OS_SCREENS.map((screen) => ({
  screen,
  href: `/scholar-os/${screen}`,
  label: LABELS[screen],
}));

const SHELL_LABELS: ScholarOsShellLabels = {
  sidebarTitle: "Okkhor Scholar",
  sidebarSubtitle: "Enterprise Creator",
  brand: "Okkhor",
  sidebarIcon: SCHOLAR_OS_SIDEBAR_ICON,
  returnToArchiveTitle: "Back to Okkhor All Episodes",
  newUpload: "New Upload",
  allEpisodes: "All Episodes",
  support: "Support",
  exit: "Exit Scholar OS",
  backToArchive: "Back to All Episodes",
  openMenu: "Open navigation menu",
  toggleTheme: "Toggle archive theme",
  toggleThemeTitle: "Switch the archive between dark and light",
  notifications: "Notifications",
  settings: "Settings",
  openProfile: "Open your profile",
  dismissToast: "Dismiss notification",
  supportToast: "Scholar OS documentation & enterprise support desk ready.",
};

async function signInAs(roles: ("learner" | "scholar" | "admin")[] = ["scholar"]): Promise<string> {
  const result = await provisionUser({
    email: "member-01712345678@example.com",
    phoneNumber: "01712345678",
    displayName: "Ahsan Habib",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles,
  });

  state.accessToken = result.tokens.accessToken;

  return result.user.id;
}

describe("Scholar OS shell", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetSettingsStoreForTesting();
    resetNotificationStoreForTesting();
    state.accessToken = undefined;
    state.pathname = "/scholar-os/analytics";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("redirects an anonymous visitor to sign-in", async () => {
    await expect(ScholarOsLayout({ children: <p>Workspace body</p> })).rejects.toThrow(
      "NEXT_REDIRECT:/auth?next=%2Fscholar-os",
    );
  });

  it("gates a signed-in learner behind the Scholar Verification CTA", async () => {
    await signInAs(["learner"]);

    await renderServer(ScholarOsLayout({ children: <p>Workspace body</p> }));

    expect(screen.getByText("Verified Scholar access required")).toBeInTheDocument();
    expect(screen.queryByText("Workspace body")).not.toBeInTheDocument();
  });

  it("resolves the workspace chrome for a verified scholar", async () => {
    await signInAs(["scholar"]);

    await renderServer(ScholarOsLayout({ children: <p>Workspace body</p> }));

    expect(screen.getByText("Workspace body")).toBeInTheDocument();
    expect(screen.getByText("Okkhor Scholar")).toBeInTheDocument();
    expect(screen.getByText("Ahsan Habib")).toBeInTheDocument();
    expect(screen.getAllByText("Analytics").length).toBeGreaterThan(0);
  });

  it("marks the active screen and raises the support toast", () => {
    state.pathname = "/scholar-os/revenue";

    render(
      <ScholarOsShell
        labels={SHELL_LABELS}
        navItems={NAV_ITEMS}
        tabs={TABS}
        theme="dark"
        unreadCount={3}
        viewer={{ name: "Ahsan Habib", initials: "AH", tierBadge: "Learner" }}
      >
        <p>Screen body</p>
      </ScholarOsShell>,
    );

    const activeLink = screen.getAllByRole("link", { name: /Revenue/ })[0];
    const inactiveLink = screen.getAllByRole("link", { name: /Analytics/ })[0];

    expect(activeLink.className.split(" ")).toContain("bg-surface-container");
    expect(activeLink.className.split(" ")).toContain("text-primary");
    expect(inactiveLink.className.split(" ")).not.toContain("text-primary");

    expect(screen.getByRole("link", { name: /Support/ })).toHaveAttribute("href", "/feedback");
    expect(screen.getByRole("link", { name: /All Episodes/ })).toHaveAttribute("href", "/archive");
  });

  it("persists the archive theme when the toggle is used", () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <ScholarOsShell
        labels={SHELL_LABELS}
        navItems={NAV_ITEMS}
        tabs={TABS}
        theme="dark"
        unreadCount={0}
        viewer={{ name: "Ahsan Habib", initials: "AH", tierBadge: "Learner" }}
      >
        <p>Screen body</p>
      </ScholarOsShell>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Toggle archive theme" }));

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/settings",
      expect.objectContaining({ method: "PATCH", credentials: "include" }),
    );
  });
});

import { fireEvent, render, screen } from "@testing-library/react";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => undefined,
  }),
}));

vi.mock("@/app/settings-session", () => ({
  getSettingsViewer: vi.fn().mockResolvedValue(null),
}));

import RootArchiveHomePage from "@/app/(okhor)/page";
import { GET as getSessionRoute } from "@/app/api/auth/session/route";
import manifest from "@/app/manifest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { resetContentStoreForTesting } from "@/src/modules/content/infrastructure/content-store";
import { OkkhorConsumerShell } from "@/src/modules/experience/ui/consumer/consumer-shell";
import { MasterArchiveScreen } from "@/src/modules/experience/ui/consumer/master-archive-screen";
import { ScholarOsShell } from "@/src/modules/experience/ui/scholar-os/scholar-os-shell";
import { ensureSession } from "@/src/modules/identity/client/session-client";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { renderServer } from "@/tests/support/render-server";

describe("Wave 1 — First-impression polish", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetContentStoreForTesting();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders guest hero with a single <h1> and unfiltered empty-state copy on empty /", async () => {
    await renderServer(RootArchiveHomePage({}));

    const headings = screen.getAllByRole("heading", { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent(/Where Scholarly Depth Meets/i);
    expect(screen.getByText(/No published monographs in the archive yet/i)).toBeInTheDocument();
    expect(screen.queryByText(/No published monographs match your filter/i)).not.toBeInTheDocument();
  });

  it("switches archive empty-state copy when a filter is active and supports clearing filters", () => {
    render(
      <OkkhorConsumerShell theme="dark" unreadCount={0}>
        <MasterArchiveScreen initialSavedIds={[]} isAuthenticated={false} items={[]} />
      </OkkhorConsumerShell>,
    );

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/Master Research Archive/i);
    expect(screen.getByText(/No published monographs in the archive yet/i)).toBeInTheDocument();

    const filterInput = screen.getByPlaceholderText(/Filter archive by title/i);
    fireEvent.change(filterInput, { target: { value: "Quantum" } });

    expect(screen.getByText(/No published monographs match your filter/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Clear filters/i }));
    expect(screen.getByText(/No published monographs in the archive yet/i)).toBeInTheDocument();
  });

  it("returns quiet 200 unauthenticated probe from GET /api/auth/session and skips /api/auth/refresh", async () => {
    const req = new NextRequest("http://localhost:3000/api/auth/session", { method: "GET" });
    const res = await getSessionRoute(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      authenticated: boolean;
      user: unknown;
      sessionId: unknown;
      canRefresh: boolean;
    };
    expect(body).toEqual({
      authenticated: false,
      user: null,
      sessionId: null,
      canRefresh: false,
    });

    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(ensureSession()).rejects.toThrow("No active session.");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/session",
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("serves robots, manifest, and sitemap metadata cleanly", async () => {
    const robotsConfig = robots();
    expect(robotsConfig.sitemap).toMatch(/\/sitemap\.xml$/);

    const manifestConfig = manifest();
    expect(manifestConfig.short_name).toBe("Okkhor");
    expect(manifestConfig.start_url).toBe("/");

    const entries = await sitemap();
    expect(entries.some((e) => e.url.endsWith("/"))).toBe(true);
    expect(entries.some((e) => e.url.endsWith("/archive"))).toBe(true);
    expect(entries.some((e) => e.url.endsWith("/scholars"))).toBe(true);
  });

  it("points Scholar OS header notifications bell to /inbox", () => {
    render(
      <ScholarOsShell
        labels={{
          sidebarTitle: "Okkhor Scholar",
          sidebarSubtitle: "Enterprise Creator",
          brand: "Okkhor",
          sidebarIcon: "school",
          returnToArchiveTitle: "Back to Okkhor Master Archive",
          newUpload: "New Upload",
          masterArchive: "Master Archive",
          support: "Support",
          exit: "Exit Scholar OS",
          backToArchive: "Back to Master Archive",
          openMenu: "Open navigation menu",
          toggleTheme: "Toggle archive theme",
          toggleThemeTitle: "Switch the archive between dark and light",
          notifications: "Notifications",
          settings: "Settings",
          openProfile: "Open your profile",
          dismissToast: "Dismiss notification",
          supportToast: "Scholar OS documentation & enterprise support desk ready.",
        }}
        navItems={[]}
        tabs={[]}
        theme="dark"
        unreadCount={2}
        viewer={{ name: "Dr. Rahman", initials: "DR", tierBadge: "Verified Scholar" }}
      >
        <div>Workspace</div>
      </ScholarOsShell>,
    );

    expect(screen.getByRole("link", { name: /Notifications/i })).toHaveAttribute("href", "/inbox");
  });

  it("displays Ctrl K shortcut hint on non-Apple platforms", () => {
    render(
      <OkkhorConsumerShell theme="dark" unreadCount={0}>
        <div>Body</div>
      </OkkhorConsumerShell>,
    );

    expect(screen.getByText("Ctrl K")).toBeInTheDocument();
  });
});

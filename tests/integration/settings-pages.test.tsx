import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";

import SettingsLayout from "@/app/settings/layout";
import SettingsPage from "@/app/settings/page";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import type { UserRole } from "@/src/modules/identity/domain/auth-types";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { createDefaultPreferences } from "@/src/modules/settings/domain/settings-config";
import { resetSettingsStoreForTesting } from "@/src/modules/settings/infrastructure/settings-store";
import { SettingsWorkbench } from "@/src/modules/settings/ui/settings-workbench";
import { renderServer } from "@/tests/support/render-server";

const cookieState = vi.hoisted(() => ({ accessToken: undefined as string | undefined }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (cookieState.accessToken ? { name, value: cookieState.accessToken } : undefined),
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/settings",
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

function sessionUser(roles: UserRole[], id: string) {
  return {
    id,
    phoneNumber: "+8801712345678",
    displayName: "Ahsan Habib",
    locale: "bn-BD",
    roles,
    createdAt: "2026-07-18T00:00:00.000Z",
    updatedAt: "2026-07-18T00:00:00.000Z",
    passwordUpdatedAt: "2026-07-18T00:00:00.000Z",
  };
}

async function signInAs(): Promise<string> {
  const result = await provisionUser({
    email: "member-01712345678@example.com",
    phoneNumber: "01712345678",
    displayName: "Ahsan Habib",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: ["learner"],
  });

  cookieState.accessToken = result.tokens.accessToken;

  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ user: sessionUser(["learner"], result.user.id), sessionId: "sess-12345678" }), {
        status: 200,
      }),
    ),
  );

  return result.user.id;
}

describe("settings pages", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetSettingsStoreForTesting();
    cookieState.accessToken = undefined;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("redirects an anonymous visitor to sign-in", async () => {
    await expect(SettingsPage()).rejects.toThrow("NEXT_REDIRECT:/auth?next=/settings");
  });

  it("renders the settings workbench inside the session-backed workspace chrome", async () => {
    await signInAs();

    await renderServer(SettingsLayout({ children: <p>Settings body</p> }));

    expect(await screen.findByText(/Signed in as Ahsan Habib/i)).toBeInTheDocument();
    expect(screen.getByText("Settings body")).toBeInTheDocument();
  });

  it("renders the four sections with the member's current values", async () => {
    await signInAs();

    await renderServer(SettingsPage());

    expect(screen.getByRole("heading", { name: "Account" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Appearance" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Notifications" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Accessibility" })).toBeInTheDocument();

    expect(screen.getByLabelText(/Full name/i)).toHaveValue("Ahsan Habib");
    expect(screen.getByRole("button", { name: "Dark" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("switch", { name: "Email dispatch" })).toHaveAttribute("aria-checked", "true");
  });

  it("saves account details and preferences in one action", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <SettingsWorkbench
        initialDisplayName="Ahsan Habib"
        initialEmail="member@example.com"
        initialPreferences={createDefaultPreferences("u-1", "2026-01-01T00:00:00.000Z")}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Save archive settings/i }));

    expect(await screen.findByText(/Archive settings saved/i)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/profile", expect.objectContaining({ method: "PATCH" }));
    expect(fetchMock).toHaveBeenCalledWith("/api/settings", expect.objectContaining({ method: "PATCH" }));
  });

  it("discards edits back to the server-rendered values", () => {
    render(
      <SettingsWorkbench
        initialDisplayName="Ahsan Habib"
        initialEmail="member@example.com"
        initialPreferences={createDefaultPreferences("u-1", "2026-01-01T00:00:00.000Z")}
      />,
    );

    fireEvent.change(screen.getByLabelText(/Full name/i), { target: { value: "Changed Name" } });
    expect(screen.getByLabelText(/Full name/i)).toHaveValue("Changed Name");

    fireEvent.click(screen.getByRole("button", { name: /Discard changes/i }));

    expect(screen.getByLabelText(/Full name/i)).toHaveValue("Ahsan Habib");
  });

  it("renders the per-category notification toggles with security locked on", () => {
    render(
      <SettingsWorkbench
        initialDisplayName="Ahsan Habib"
        initialEmail="member@example.com"
        initialPreferences={createDefaultPreferences("u-1", "2026-01-01T00:00:00.000Z")}
      />,
    );

    // Security is transactional: rendered on and non-interactive, with the explanatory hint (D9).
    const securitySwitch = screen.getByRole("switch", { name: "Security alerts" });
    expect(securitySwitch).toHaveAttribute("aria-checked", "true");
    expect(securitySwitch).toBeDisabled();
    expect(
      screen.getByText("Always on — account-security alerts can't be turned off."),
    ).toBeInTheDocument();

    expect(screen.getByRole("switch", { name: "Membership" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("switch", { name: "Content & review" })).toBeEnabled();
    expect(screen.getByRole("switch", { name: "Community" })).toBeEnabled();
    expect(screen.getByRole("switch", { name: "Journal club" })).toBeEnabled();
  });

  it("includes the per-category toggles in the save payload", async () => {
    let settingsBody: unknown;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/settings") {
        settingsBody = JSON.parse(String(init?.body));
      }

      return new Response(JSON.stringify({}), { status: 200 });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(
      <SettingsWorkbench
        initialDisplayName="Ahsan Habib"
        initialEmail="member@example.com"
        initialPreferences={createDefaultPreferences("u-1", "2026-01-01T00:00:00.000Z")}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Save archive settings/i }));
    await screen.findByText(/Archive settings saved/i);

    expect(settingsBody).toMatchObject({
      notifySecurity: true,
      notifyMembership: true,
      notifyContent: true,
      notifyCommunity: true,
      notifySessions: true,
    });
  });
});

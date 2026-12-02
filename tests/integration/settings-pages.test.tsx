import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";

import SettingsLayout from "@/app/settings/layout";
import SettingsPage from "@/app/settings/page";
import { registerUser } from "@/src/modules/identity/application/auth-service";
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
  const result = await registerUser({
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

  it("renders the sections with the member's current values", async () => {
    await signInAs();

    await renderServer(SettingsPage());

    expect(screen.getByRole("heading", { name: "Account" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Appearance" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Notifications" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Membership" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Accessibility" })).toBeInTheDocument();

    expect(screen.getByLabelText(/Full name/i)).toHaveValue("Ahsan Habib");
    expect(screen.getByRole("button", { name: "Dark" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("switch", { name: "Email dispatch" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("switch", { name: "Automatic payment check" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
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
});

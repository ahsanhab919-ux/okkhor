import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";

import { createDefaultPreferences } from "@/src/modules/settings/domain/settings-config";
import { SettingsWorkbench } from "@/src/modules/settings/ui/settings-workbench";

/**
 * The legacy `/settings` page and layout were retired in WP-L0 — the route/config now 308 to the
 * Account Hub (`/account/preferences`). The `SettingsWorkbench` island they mounted is still the
 * account hub's workbench, so its behaviour stays covered here.
 */
describe("settings workbench", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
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

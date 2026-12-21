import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { createDefaultPreferences } from "@/src/modules/settings/domain/settings-config";
import { SettingsWorkbench } from "@/src/modules/settings/ui/settings-workbench";

function renderWorkbench() {
  return render(
    <SettingsWorkbench
      initialDisplayName="Ahsan Habib"
      initialEmail="member@example.com"
      initialPreferences={createDefaultPreferences("u-1", "2026-01-01T00:00:00.000Z")}
    />,
  );
}

describe("grouped notification preferences", () => {
  it("groups the toggles under Email, Push notifications, and Your Account legends", () => {
    renderWorkbench();

    for (const legend of ["Email", "Push notifications", "Your Account"]) {
      expect(screen.getByRole("group", { name: legend })).toBeTruthy();
    }
  });

  it("mutes every optional channel but keeps Security alerts on when Unsubscribe from all is confirmed", () => {
    renderWorkbench();

    fireEvent.click(screen.getByRole("button", { name: "Unsubscribe from all" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Unsubscribe from all" }));

    expect(screen.queryByRole("dialog")).toBeNull();

    for (const name of [
      "Email dispatch",
      "System push",
      "Weekly roundups",
      "Membership",
      "Content & review",
      "Community",
      "Journal club",
    ]) {
      expect(screen.getByRole("switch", { name }).getAttribute("aria-checked")).toBe("false");
    }

    const security = screen.getByRole("switch", { name: "Security alerts" });
    expect(security.getAttribute("aria-checked")).toBe("true");
    expect(security).toBeDisabled();
  });
});

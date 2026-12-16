import { render, screen } from "@testing-library/react";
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
});

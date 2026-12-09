import { vi } from "vitest";

import AdminSettingsPage from "@/app/(staff)/admin/settings/page";

vi.mock("next/navigation", () => ({
  permanentRedirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

describe("retired /admin/settings", () => {
  it("permanently redirects to the surviving console route", async () => {
    await expect(AdminSettingsPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      "NEXT_REDIRECT:/admin-console/settings",
    );
  });
});

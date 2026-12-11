import { vi } from "vitest";

import AdminOverviewPage from "@/app/(staff)/admin/page";

vi.mock("next/navigation", () => ({
  permanentRedirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

describe("retired /admin", () => {
  it("permanently redirects to the surviving console route", async () => {
    await expect(AdminOverviewPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      "NEXT_REDIRECT:/admin-console",
    );
  });
});

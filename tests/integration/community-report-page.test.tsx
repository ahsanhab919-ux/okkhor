import { vi } from "vitest";

import AdminCommunityReportsPage from "@/app/(staff)/admin/community/reports/page";

vi.mock("next/navigation", () => ({
  permanentRedirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

describe("retired /admin/community/reports", () => {
  it("permanently redirects to the surviving console route", async () => {
    await expect(AdminCommunityReportsPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      "NEXT_REDIRECT:/admin-console/community/reports",
    );
  });
});

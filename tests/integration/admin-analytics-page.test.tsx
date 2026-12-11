import { vi } from "vitest";

import AdminAnalyticsPage from "@/app/(staff)/admin/analytics/page";

vi.mock("next/navigation", () => ({
  permanentRedirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

describe("retired /admin/analytics", () => {
  it("permanently redirects to the surviving console route", async () => {
    await expect(AdminAnalyticsPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      "NEXT_REDIRECT:/admin-console/analytics",
    );
  });
});

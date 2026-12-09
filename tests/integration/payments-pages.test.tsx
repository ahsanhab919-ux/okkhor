import { vi } from "vitest";

import AdminPaymentsPage from "@/app/(staff)/admin/payments/page";

vi.mock("next/navigation", () => ({
  permanentRedirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

describe("retired /admin/payments", () => {
  it("permanently redirects to the surviving console route", async () => {
    await expect(AdminPaymentsPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      "NEXT_REDIRECT:/admin-console/payments",
    );
  });
});

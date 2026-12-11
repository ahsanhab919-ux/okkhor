import { vi } from "vitest";

import AdminScholarsPage from "@/app/(staff)/admin/scholars/page";

vi.mock("next/navigation", () => ({
  permanentRedirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

describe("retired /admin/scholars", () => {
  it("permanently redirects to the surviving console route", async () => {
    await expect(AdminScholarsPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      "NEXT_REDIRECT:/admin-console/scholars",
    );
  });

  it("forwards the status filter into the console", async () => {
    await expect(
      AdminScholarsPage({ searchParams: Promise.resolve({ status: "submitted" }) }),
    ).rejects.toThrow("NEXT_REDIRECT:/admin-console/scholars?status=submitted");
  });
});

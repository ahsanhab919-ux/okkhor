import { vi } from "vitest";

import AdminContentPage from "@/app/(staff)/admin/content/page";

vi.mock("next/navigation", () => ({
  permanentRedirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

describe("retired /admin/content", () => {
  it("permanently redirects to the surviving console route", async () => {
    await expect(AdminContentPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      "NEXT_REDIRECT:/admin-console/content",
    );
  });

  it("forwards the status filter into the console", async () => {
    await expect(
      AdminContentPage({ searchParams: Promise.resolve({ status: "published" }) }),
    ).rejects.toThrow("NEXT_REDIRECT:/admin-console/content?status=published");
  });
});

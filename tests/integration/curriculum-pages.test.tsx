import { vi } from "vitest";

import AdminCurriculumPage from "@/app/(staff)/admin/curriculum/page";

vi.mock("next/navigation", () => ({
  permanentRedirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

describe("retired /admin/curriculum", () => {
  it("permanently redirects to the surviving console route", async () => {
    await expect(AdminCurriculumPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      "NEXT_REDIRECT:/admin-console/curriculum",
    );
  });
});

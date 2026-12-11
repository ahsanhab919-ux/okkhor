import { vi } from "vitest";

import AdminContentReviewDetailPage from "@/app/(staff)/admin/content/review/[id]/page";
import AdminContentReviewPage from "@/app/(staff)/admin/content/review/page";

vi.mock("next/navigation", () => ({
  permanentRedirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

describe("retired /admin/content/review", () => {
  it("permanently redirects the queue to the console content register", async () => {
    await expect(AdminContentReviewPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      "NEXT_REDIRECT:/admin-console/content",
    );
  });

  it("permanently redirects a submission detail to the console content register", async () => {
    await expect(
      AdminContentReviewDetailPage({ params: Promise.resolve({ id: "x" }) }),
    ).rejects.toThrow("NEXT_REDIRECT:/admin-console/content/x");
  });
});

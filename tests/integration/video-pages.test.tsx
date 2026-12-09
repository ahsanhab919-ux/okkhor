import { vi } from "vitest";

import AdminVideoPage from "@/app/(staff)/admin/video/page";

vi.mock("next/navigation", () => ({
  permanentRedirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

describe("retired /admin/video", () => {
  it("permanently redirects to the surviving console route", async () => {
    await expect(AdminVideoPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      "NEXT_REDIRECT:/admin-console/video",
    );
  });
});

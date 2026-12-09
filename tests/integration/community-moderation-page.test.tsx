import { vi } from "vitest";

import AdminCommunityThreadPage from "@/app/(staff)/admin/community/[id]/page";
import AdminCommunityPage from "@/app/(staff)/admin/community/page";

vi.mock("next/navigation", () => ({
  permanentRedirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

describe("retired /admin/community", () => {
  it("permanently redirects the moderation queue to the surviving console route", async () => {
    await expect(AdminCommunityPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      "NEXT_REDIRECT:/admin-console/community",
    );
  });

  it("permanently redirects a moderator thread to the surviving console route", async () => {
    await expect(
      AdminCommunityThreadPage({ params: Promise.resolve({ id: "t1" }) }),
    ).rejects.toThrow("NEXT_REDIRECT:/admin-console/community/t1");
  });
});

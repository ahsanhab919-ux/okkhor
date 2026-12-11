import { vi } from "vitest";

import AdminAiPage from "@/app/(staff)/admin/ai/page";

vi.mock("next/navigation", () => ({
  permanentRedirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

describe("retired /admin/ai", () => {
  it("permanently redirects to the surviving console route", async () => {
    await expect(AdminAiPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      "NEXT_REDIRECT:/admin-console/ai",
    );
  });
});

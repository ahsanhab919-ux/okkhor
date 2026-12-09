import { vi } from "vitest";

import AdminCommunicationsPage from "@/app/(staff)/admin/communications/page";

vi.mock("next/navigation", () => ({
  permanentRedirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

describe("retired /admin/communications", () => {
  it("permanently redirects to the surviving console route", async () => {
    await expect(AdminCommunicationsPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      "NEXT_REDIRECT:/admin-console/communications",
    );
  });
});

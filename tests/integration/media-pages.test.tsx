import { vi } from "vitest";

import AdminUploadDetailPage from "@/app/(staff)/admin/upload/[id]/page";
import AdminUploadPage from "@/app/(staff)/admin/upload/page";

vi.mock("next/navigation", () => ({
  permanentRedirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

describe("retired /admin/upload", () => {
  it("permanently redirects the register to the surviving console route", async () => {
    await expect(AdminUploadPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      "NEXT_REDIRECT:/admin-console/upload",
    );
  });

  it("permanently redirects a batch detail to the surviving console route", async () => {
    await expect(
      AdminUploadDetailPage({ params: Promise.resolve({ id: "b1" }) }),
    ).rejects.toThrow("NEXT_REDIRECT:/admin-console/upload/b1");
  });
});

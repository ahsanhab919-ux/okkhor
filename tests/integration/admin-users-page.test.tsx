import { vi } from "vitest";

import AdminUsersPage from "@/app/(staff)/admin/users/page";

vi.mock("next/navigation", () => ({
  permanentRedirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

describe("retired /admin/users", () => {
  it("permanently redirects to the surviving console route", async () => {
    await expect(AdminUsersPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      "NEXT_REDIRECT:/admin-console/users",
    );
  });

  it("forwards the role filter into the console", async () => {
    await expect(
      AdminUsersPage({ searchParams: Promise.resolve({ role: "admin" }) }),
    ).rejects.toThrow("NEXT_REDIRECT:/admin-console/users?role=admin");
  });
});

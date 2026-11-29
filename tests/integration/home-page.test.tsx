import React from "react";
import { screen } from "@testing-library/react";
import { vi } from "vitest";

import HomePage from "@/app/page";
import { renderServer } from "@/tests/support/render-server";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/",
}));

describe("HomePage", () => {
  it("renders the premium archive landing experience", async () => {
    await renderServer(HomePage());

    expect(screen.getByRole("heading", { name: /The World's Best Research, Simplified in Bangla\./i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Explore the Archive/i })).toHaveAttribute("href", "#archive");
    expect(screen.getByRole("link", { name: /Sign In with Phone/i })).toHaveAttribute("href", "/auth");
    expect(screen.getByRole("heading", { name: /Netflix for Knowledge/i })).toBeInTheDocument();
    expect(screen.getByText(/The Quantum Revolution/i)).toBeInTheDocument();
  });
});

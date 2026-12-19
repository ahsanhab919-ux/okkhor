import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OwnerHeaderActions } from "@/src/modules/experience/ui/owner/owner-header-actions";
import OwnerConsoleLayout from "@/app/(staff)/owner/layout";

const replace = vi.fn();
const refresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, refresh }),
  redirect: vi.fn(),
}));

const mockCookiesGet = vi.fn();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (...args: unknown[]) => mockCookiesGet(...args),
  }),
}));

const mockGetSessionFromAccessToken = vi.fn();
vi.mock("@/src/modules/identity/application/auth-service", () => ({
  getSessionFromAccessToken: (...args: unknown[]) => mockGetSessionFromAccessToken(...args),
}));

vi.mock("@/app/i18n-cookie", () => ({
  getLocale: async () => "en",
}));

describe("OwnerHeaderActions & OwnerConsoleLayout (Finding #2)", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders Admin Console link, owner display name, and Sign out button", () => {
    render(<OwnerHeaderActions displayName="Platform Owner" />);

    const adminLink = screen.getByRole("link", { name: "Admin Console" });
    expect(adminLink).toHaveAttribute("href", "/admin-console");
    expect(screen.getByText("Platform Owner")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeEnabled();
  });

  it("calls POST /api/auth/owner/logout and redirects to /auth/owner on Sign out", async () => {
    let resolveLogout!: () => void;
    fetchMock.mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveLogout = () => resolve(new Response(JSON.stringify({ success: true }), { status: 200 }));
        }),
    );

    render(<OwnerHeaderActions displayName="Platform Owner" />);

    const button = screen.getByRole("button", { name: "Sign out" });
    fireEvent.click(button);

    expect(screen.getByRole("button", { name: "Signing out…" })).toBeDisabled();
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/owner/logout", {
      method: "POST",
      credentials: "include",
    });

    resolveLogout();

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith("/auth/owner");
      expect(refresh).toHaveBeenCalled();
    });
  });

  it("wires OwnerHeaderActions inside the OwnerConsoleLayout header", async () => {
    mockCookiesGet.mockReturnValue({ value: "owner-access-token" });
    mockGetSessionFromAccessToken.mockResolvedValue({
      sessionId: "sess-owner",
      user: {
        id: "u-owner",
        displayName: "Chief Owner",
        staffTier: "owner",
      },
    });

    const element = await OwnerConsoleLayout({ children: <div>Console Body</div> });
    render(element);

    const header = screen.getByRole("banner");
    expect(within(header).getByRole("link", { name: "Admin Console" })).toHaveAttribute(
      "href",
      "/admin-console",
    );
    expect(within(header).getByText("Chief Owner")).toBeInTheDocument();
    expect(within(header).getByRole("button", { name: "Sign out" })).toBeInTheDocument();
    expect(screen.getByText("Console Body")).toBeInTheDocument();
  });
});

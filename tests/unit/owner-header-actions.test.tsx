import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OwnerHeaderActions } from "@/src/modules/experience/ui/owner/owner-header-actions";
import OwnerConsoleLayout from "@/app/(staff)/owner/layout";
import {
  fetchWithStaffSession,
  ownerReplaceScopes,
  SessionClientError,
} from "@/src/modules/identity/client/session-client";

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

const mockGetPreferences = vi.fn();
vi.mock("@/src/modules/settings/application/settings-service", () => ({
  getPreferences: (...args: unknown[]) => mockGetPreferences(...args),
}));

describe("OwnerHeaderActions & OwnerConsoleLayout (Finding #2)", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetPreferences.mockResolvedValue({ theme: "dark" });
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
    const { container } = render(element);

    expect(container.firstElementChild).toHaveClass("okhor-shell", "dark");

    const header = screen.getByRole("banner");
    expect(within(header).getByRole("link", { name: "Admin Console" })).toHaveAttribute(
      "href",
      "/admin-console",
    );
    expect(within(header).getByText("Chief Owner")).toBeInTheDocument();
    expect(within(header).getByRole("button", { name: "Sign out" })).toBeInTheDocument();
    expect(screen.getByText("Console Body")).toBeInTheDocument();
  });

  it("shows an inline error and stays on the page when POST /api/auth/owner/logout fails (P2 #9)", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: { message: "Logout unavailable." } }), { status: 500 }),
    );

    render(<OwnerHeaderActions displayName="Platform Owner" />);

    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Logout unavailable.");
    expect(screen.getByRole("button", { name: "Sign out" })).toBeEnabled();
    expect(replace).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("silently refreshes owner session on 401 and retries the mutation once (P1 #6)", async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: "Owner access token is required." } }), {
          status: 401,
        }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ scopes: ["finance"] }), { status: 200 }));

    const result = await ownerReplaceScopes({
      userId: "u-admin-1",
      scopes: ["finance"],
      freshTotp: "123456",
    });

    expect(result).toEqual(["finance"]);
    expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/auth/owner/refresh", {
      method: "POST",
      credentials: "include",
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("throws SessionClientError(401) when silent owner refresh also fails (P1 #6)", async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: "Session expired." } }), { status: 401 }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: "Invalid refresh." } }), { status: 401 }));

    await expect(
      ownerReplaceScopes({ userId: "u-admin-1", scopes: ["finance"], freshTotp: "123456" }),
    ).rejects.toSatisfy(
      (err: unknown) => err instanceof SessionClientError && err.status === 401,
    );
  });

  it("fetchWithStaffSession tries owner refresh then standard refresh on 401 and retries once (P1-9)", async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response(null, { status: 401 })) // owner refresh fails
      .mockResolvedValueOnce(new Response(null, { status: 200 })) // standard refresh succeeds
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));

    const res = await fetchWithStaffSession("/api/admin/tasks", { method: "POST" });

    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/auth/owner/refresh", {
      method: "POST",
      credentials: "include",
    });
    expect(fetchMock).toHaveBeenNthCalledWith(3, "/api/auth/refresh", {
      method: "POST",
      credentials: "include",
    });
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("OwnerConsoleLayout respects light theme preference (P2-8)", async () => {
    mockCookiesGet.mockReturnValue({ value: "owner-access-token" });
    mockGetSessionFromAccessToken.mockResolvedValue({
      sessionId: "sess-owner",
      user: { id: "u-owner", displayName: "Chief Owner", staffTier: "owner", roles: [] },
    });
    mockGetPreferences.mockResolvedValue({ theme: "light" });

    const element = await OwnerConsoleLayout({ children: <div>Light Body</div> });
    const { container } = render(element);

    expect(container.firstElementChild).toHaveClass("okhor-shell");
    expect(container.firstElementChild).not.toHaveClass("dark");
  });
});

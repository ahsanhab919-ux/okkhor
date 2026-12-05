import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";

import SecuritySettingsPage from "@/app/settings/security/page";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { SecurityWorkbench } from "@/src/modules/identity/ui/security-workbench";
import { renderServer } from "@/tests/support/render-server";

const cookieState = vi.hoisted(() => ({ accessToken: undefined as string | undefined }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (cookieState.accessToken ? { name, value: cookieState.accessToken } : undefined),
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/settings/security",
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

async function signIn() {
  const result = await provisionUser({
    email: "member-01712345678@example.com",
    phoneNumber: "01712345678",
    displayName: "Ahsan Habib",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: ["learner"],
  });

  cookieState.accessToken = result.tokens.accessToken;

  return result;
}

describe("security page", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    cookieState.accessToken = undefined;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("redirects an anonymous visitor to sign-in", async () => {
    await expect(SecuritySettingsPage()).rejects.toThrow("NEXT_REDIRECT:/auth?next=/settings/security");
  });

  it("lists the member's sessions and the change-password form", async () => {
    await signIn();

    await renderServer(SecuritySettingsPage());

    expect(screen.getByRole("heading", { name: "Security" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Active sessions" })).toBeInTheDocument();
    expect(screen.getByText("This device")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Current password$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^New password$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Confirm new password$/i)).toBeInTheDocument();
  });

  it("signs a session out through the API", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <SecurityWorkbench
        sessions={[
          {
            id: "s-current",
            createdAt: "2026-03-01T00:00:00.000Z",
            expiresAt: "2026-04-01T00:00:00.000Z",
            isCurrent: true,
          },
          {
            id: "s-other",
            createdAt: "2026-02-01T00:00:00.000Z",
            expiresAt: "2026-04-01T00:00:00.000Z",
            isCurrent: false,
          },
        ]}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));

    expect(await screen.findByText(/That session has been signed out/i)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/sessions/s-other",
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  it("shows when a session was last seen", () => {
    render(
      <SecurityWorkbench
        sessions={[
          {
            id: "s-current",
            createdAt: "2026-03-01T00:00:00.000Z",
            expiresAt: "2026-04-01T00:00:00.000Z",
            lastSeenAt: "2026-03-20T00:00:00.000Z",
            isCurrent: true,
          },
        ]}
      />,
    );

    expect(screen.getByText("Last seen 2026-03-20")).toBeInTheDocument();
  });

  it("changes the password when the confirmation matches", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ changed: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    render(<SecurityWorkbench sessions={[]} />);

    fireEvent.change(screen.getByLabelText(/^Current password$/i), { target: { value: "Okkhor2026" } });
    fireEvent.change(screen.getByLabelText(/^New password$/i), { target: { value: "BrandNew2026" } });
    fireEvent.change(screen.getByLabelText(/^Confirm new password$/i), { target: { value: "BrandNew2026" } });
    fireEvent.click(screen.getByRole("button", { name: /Change password/i }));

    expect(await screen.findByText(/Your password has been changed/i)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/password",
      expect.objectContaining({ method: "PATCH" }),
    );
  });

  it("refuses to submit when the confirmation does not match", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    render(<SecurityWorkbench sessions={[]} />);

    fireEvent.change(screen.getByLabelText(/^Current password$/i), { target: { value: "Okkhor2026" } });
    fireEvent.change(screen.getByLabelText(/^New password$/i), { target: { value: "BrandNew2026" } });
    fireEvent.change(screen.getByLabelText(/^Confirm new password$/i), { target: { value: "Different2026" } });
    fireEvent.click(screen.getByRole("button", { name: /Change password/i }));

    expect(await screen.findByText(/do not match/i)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

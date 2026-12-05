import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";

import { SecurityWorkbench } from "@/src/modules/identity/ui/security-workbench";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
}));

/**
 * The legacy `/settings/security` page was retired in WP-L0 — the config now 308s it to
 * `/account/security`. The `SecurityWorkbench` island it mounted is still the account hub's
 * security workbench, so its behaviour stays covered here.
 */
describe("security workbench", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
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

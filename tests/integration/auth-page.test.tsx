import React from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";

import AuthPage from "@/app/(staff)/auth/page";
import { renderServer } from "@/tests/support/render-server";

const router = {
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
};

let searchParams = new URLSearchParams();

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useSearchParams: () => searchParams,
}));

describe("AuthPage", () => {
  beforeEach(() => {
    searchParams = new URLSearchParams();
    router.push.mockReset();
    router.replace.mockReset();
    router.refresh.mockReset();
  });

  it("restores an expired session on the auth page and redirects to the requested destination", async () => {
    searchParams = new URLSearchParams("next=/scholar-verify");

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: { message: "expired" },
          }),
          { status: 401 },
        ),
      )
      .mockResolvedValueOnce(new Response("{}", { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            user: {
              id: "u-1",
              email: "member@example.com",
              displayName: "Ahsan Habib",
              locale: "bn-BD",
              roles: ["learner"],
              createdAt: "2026-07-18T00:00:00.000Z",
              updatedAt: "2026-07-18T00:00:00.000Z",
              passwordUpdatedAt: "2026-07-18T00:00:00.000Z",
            },
            sessionId: "sess-1",
          }),
          { status: 200 },
        ),
      );

    vi.stubGlobal("fetch", fetchMock);

    await renderServer(AuthPage());

    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith("/scholar-verify");
    });
    expect(router.refresh).toHaveBeenCalled();
  });

  it("captures a required email on the registration form", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("No active session"));
    vi.stubGlobal("fetch", fetchMock);

    await renderServer(AuthPage());

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    // Sign-up opens on the plan funnel (Step 1), so the account form is two steps in.
    fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    const emailInput = screen.getByLabelText(/^Email address$/i);
    expect(emailInput).toBeInTheDocument();
    expect(emailInput).toBeRequired();
  });

  it("shows reset-code guidance and does not prefill a code from a production response", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes("/api/auth/password-reset/request")) {
        return new Response(
          JSON.stringify({
            accepted: true,
            message: "If the account exists, a reset instruction has been issued.",
          }),
          { status: 200 },
        );
      }

      throw new Error("No active session");
    });

    vi.stubGlobal("fetch", fetchMock);

    await renderServer(AuthPage());

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });

    fireEvent.click(screen.getByRole("button", { name: "Get Help" }));
    fireEvent.click(screen.getByRole("button", { name: "Forgot Password?" }));
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "member@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send reset code" }));

    await waitFor(() => {
      expect(screen.getByText(/we sent a 6-digit code/i)).toBeInTheDocument();
    });
    expect(screen.getByLabelText("Reset code 1")).toHaveValue("");
  });
});

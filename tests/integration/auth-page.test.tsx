import React from "react";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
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
              emailVerifiedAt: "2026-12-01T00:00:00.000Z",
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

  it("paints the plan grid as Disney+ cards with one solid primary and no gradient header", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("No active session")));

    let container!: HTMLElement;
    await act(async () => {
      ({ container } = await renderServer(AuthPage()));
    });

    fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    const cards = Array.from(container.querySelectorAll('input[name="signup-plan"]')).map(
      (input) => input.closest("label") as HTMLElement,
    );
    expect(cards.length).toBeGreaterThan(0);

    for (const card of cards) {
      const tokens = card.className.split(/\s+/);
      expect(tokens).toContain("bg-surface-container");
      expect(tokens).toContain("rounded");
      expect(tokens).not.toContain("rounded-2xl");
    }

    // No radial-gradient plan head survives; the confirming action is a solid primary.
    expect(container.querySelector('div[style*="radial-gradient"]')).toBeNull();
    const next = screen.getByRole("button", { name: "Next" });
    expect(next.className).not.toContain("bg-gradient-to-br");
    expect(next.className.split(/\s+/)).toContain("bg-primary");
  });

  it("puts the account step on the Disney+ ramp with a flat primary and summary box", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("No active session")));

    let container!: HTMLElement;
    await act(async () => {
      ({ container } = await renderServer(AuthPage()));
    });

    fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    const emailInput = screen.getByLabelText(/^Email address$/i);
    const inputTokens = emailInput.className.split(/\s+/);
    expect(inputTokens).toContain("rounded");
    expect(inputTokens).not.toContain("rounded-xl");
    expect(inputTokens).toContain("bg-surface-container");

    // Exactly one primary action on the step, and it is flat rather than a gradient.
    const primaries = container.querySelectorAll('button[class*="bg-primary"]');
    expect(primaries.length).toBe(1);
    expect(primaries[0].className).not.toContain("bg-gradient-to-br");
  });

  it("hands a plan-carrying signup to the funnel's checkout step, not the plan hub", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);

      if (url.includes("/api/auth/session")) throw new Error("No active session");
      if (url.includes("/api/auth/register")) return new Response("{}", { status: 201 });
      if (url.includes("/api/auth/verify-email")) {
        return new Response(JSON.stringify({ sent: true }), { status: 200 });
      }

      throw new Error(`unexpected request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    await renderServer(AuthPage());

    // Sign up → plan grid (Next pre-selects the recommended plan) → account step.
    fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    fireEvent.change(screen.getByLabelText(/^Email address$/i), {
      target: { value: "new.member@example.com" },
    });
    fireEvent.change(screen.getByLabelText(/^Display name$/i), {
      target: { value: "New Member" },
    });
    fireEvent.change(screen.getByLabelText(/^Password$/i), {
      target: { value: "Str0ng-Passw0rd!" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Sign Up" }));

    await waitFor(() => {
      expect(router.replace).toHaveBeenCalled();
    });

    const destination = decodeURIComponent(String(router.replace.mock.calls.at(-1)?.[0] ?? ""));
    expect(destination).toContain("/auth/verify?");
    expect(destination).toContain("/account/plan?plan=");
    expect(destination).toContain("step=payment");
  });

  it("renders a compact utility footer with language toggle and help, privacy, and terms links", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("No active session")));

    await renderServer(AuthPage());

    expect(screen.getByRole("link", { name: "Help Center" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Privacy Policy" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Terms of Service" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "EN" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "বাংলা" })).toHaveAttribute("aria-checked", "false");
  });
});

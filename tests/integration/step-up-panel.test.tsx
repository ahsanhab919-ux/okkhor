import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";

const replaceMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock, refresh: vi.fn(), push: vi.fn() }),
}));

import { LOGIN_STEPUP_RESEND_COOLDOWN_SECONDS } from "@/src/modules/identity/domain/auth-config";
import { StepUpPanel, type StepUpPanelLabels } from "@/src/modules/identity/ui/step-up-panel";

const labels: StepUpPanelLabels = {
  subtitle: "This looks like a new device.",
  sentToEmail: "We sent a 6-digit code to {destination}.",
  sentToEmailAndPhone: "We sent a 6-digit code to {destination} and your mobile.",
  fieldCode: "Sign-in code",
  submit: "Confirm and sign in",
  submitting: "Confirming...",
  resend: "Resend code",
  resendIn: "Resend in {seconds}s",
  resent: "A new code is on its way.",
  invalid: "That code is incorrect or has expired.",
  requestFailed: "Could not send the code. Please try again.",
  signOut: "Start over",
};

describe("step-up panel", () => {
  beforeEach(() => {
    replaceMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("names the masked destination and confirms the code", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ user: { id: "u-1" } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    render(<StepUpPanel labels={labels} nextPath="/library" sentTo="m•••@example.com" />);

    expect(screen.getByText(/m•••@example\.com/)).toBeInTheDocument();

    fireEvent.paste(screen.getByLabelText("Sign-in code 1"), {
      clipboardData: { getData: () => "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirm and sign in" }));

    await waitFor(() => expect(replaceMock).toHaveBeenCalledWith("/library"));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/login/step-up",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ code: "123456" }) }),
    );
  });

  it("resends the code once the cooldown elapses", async () => {
    vi.useFakeTimers();

    try {
      const fetchMock = vi
        .fn()
        .mockResolvedValue(new Response(JSON.stringify({ sent: true }), { status: 200 }));
      vi.stubGlobal("fetch", fetchMock);

      render(<StepUpPanel labels={labels} nextPath="/library" />);

      expect(screen.getByRole("button", { name: /Resend/ })).toBeDisabled();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(LOGIN_STEPUP_RESEND_COOLDOWN_SECONDS * 1000);
      });

      fireEvent.click(screen.getByRole("button", { name: /Resend/ }));
      await act(async () => {});

      expect(fetchMock).toHaveBeenCalledWith(
        "/api/auth/login/step-up/request",
        expect.objectContaining({ method: "POST" }),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("surfaces a rejected code as an alert", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ error: { message: "The verification code is invalid or expired." } }), {
          status: 400,
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    render(<StepUpPanel labels={labels} nextPath="/library" />);

    fireEvent.paste(screen.getByLabelText("Sign-in code 1"), {
      clipboardData: { getData: () => "000000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirm and sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The verification code is invalid or expired.",
    );
  });

  it("routes to the profile picker when profileCount > 1", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ user: { id: "u-1" }, profileCount: 2 }), { status: 200 }),
      );
    vi.stubGlobal("fetch", fetchMock);

    render(<StepUpPanel labels={labels} locale="en" nextPath="/library" />);

    fireEvent.paste(screen.getByLabelText("Sign-in code 1"), {
      clipboardData: { getData: () => "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirm and sign in" }));

    await waitFor(() =>
      expect(replaceMock).toHaveBeenCalledWith("/en/profiles?next=%2Flibrary"),
    );
  });
});

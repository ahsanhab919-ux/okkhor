import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";

import {
  PhoneEnrollmentForm,
  type PhoneEnrollmentFormLabels,
} from "@/src/modules/identity/ui/phone-enrollment-form";

const labels: PhoneEnrollmentFormLabels = {
  fieldPhone: "Mobile number",
  statusNone: "Add a mobile number to receive account alerts by SMS.",
  statusUnverified: "This number is waiting for verification.",
  statusVerified: "This mobile number is verified.",
  send: "Send code",
  sendHint: "Enter your mobile number to receive a code.",
  sending: "Sending...",
  fieldCode: "Verification code",
  confirm: "Confirm",
  confirming: "Confirming...",
  resend: "Resend code",
  resendIn: "Resend in {seconds}s",
  resent: "A new code is on its way.",
  change: "Change number",
  remove: "Remove number",
  removing: "Removing...",
  invalid: "That code is incorrect or has expired.",
  requestFailed: "Could not send the code. Please try again.",
  saved: "Mobile number saved. Enter the code we sent you.",
  savedVerified: "Mobile number verified.",
};

describe("PhoneEnrollmentForm", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends a code, confirms it, and reports the number as verified", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith("/confirm")) {
        return new Response(JSON.stringify({ user: { id: "u-1" } }), { status: 200 });
      }

      return new Response(JSON.stringify({ sent: true }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<PhoneEnrollmentForm initialVerified={false} labels={labels} />);

    fireEvent.change(screen.getByLabelText("Mobile number"), { target: { value: "01712345678" } });
    fireEvent.click(screen.getByRole("button", { name: "Send code" }));

    await waitFor(() => {
      expect(screen.getByLabelText("Verification code")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText("Verification code"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    await waitFor(() => {
      expect(screen.getByText("Mobile number verified.")).toBeInTheDocument();
    });
  });

  it("opens in the verified state when the number is already proven", () => {
    render(<PhoneEnrollmentForm initialPhoneNumber="+8801712345678" initialVerified labels={labels} />);

    expect(screen.getByText("This mobile number is verified.")).toBeInTheDocument();
  });
});

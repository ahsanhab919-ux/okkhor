import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { OwnerSigninPanel, type OwnerSigninPanelLabels } from "@/src/modules/identity/ui/owner-signin-panel";

const replace = vi.fn();
const refresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, refresh }),
}));

const ownerLogin = vi.fn();
const confirmOwnerTotp = vi.fn();
const confirmOwnerRecovery = vi.fn();
const confirmOwnerEnrollment = vi.fn();

vi.mock("@/src/modules/identity/client/session-client", () => ({
  ownerLogin: (...args: unknown[]) => ownerLogin(...args),
  confirmOwnerTotp: (...args: unknown[]) => confirmOwnerTotp(...args),
  confirmOwnerRecovery: (...args: unknown[]) => confirmOwnerRecovery(...args),
  confirmOwnerEnrollment: (...args: unknown[]) => confirmOwnerEnrollment(...args),
}));

vi.mock("@/src/modules/identity/ui/signin-sting", () => ({
  markSignInSting: vi.fn(),
}));

const labels: OwnerSigninPanelLabels = {
  heading: "Owner Sign-In",
  lead: "lead",
  fieldEmail: "Email address",
  fieldPassword: "Password",
  signIn: "Continue",
  signingIn: "Checking...",
  totpTitle: "Enter your authenticator code",
  totpLead: "totp lead",
  fieldCode: "Authenticator code",
  verify: "Verify and sign in",
  verifying: "Verifying...",
  useRecovery: "Use a recovery code instead",
  useAuthenticator: "Use your authenticator instead",
  recoveryTitle: "Enter a recovery code",
  recoveryLead: "recovery lead",
  recoveryField: "Recovery code",
  redeem: "Redeem and sign in",
  redeeming: "Redeeming...",
  enrolTitle: "Set up your authenticator",
  enrolLead: "enrol lead",
  secretLabel: "Setup key",
  uriLabel: "Setup link",
  copy: "Copy",
  copied: "Copied",
  enrolConfirm: "Confirm and continue",
  enrolling: "Confirming...",
  recoveryCodesTitle: "Save your recovery codes",
  recoveryCodesLead: "codes lead",
  recoveryCodesNote: "codes note",
  continue: "Continue to the console",
  backToMember: "Back to member sign-in",
  invalid: "That code is not valid. Try again.",
  requestFailed: "The request failed.",
};

function typeCode(code: string) {
  const boxes = screen.getAllByLabelText(/^Authenticator code \d$/);

  boxes.forEach((box, index) => {
    fireEvent.change(box, { target: { value: code[index] } });
  });
}

async function signInWithCredentials() {
  fireEvent.change(screen.getByLabelText("Email address"), {
    target: { value: "owner@example.com" },
  });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct-horse-1" } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  });
}

describe("the owner sign-in panel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ownerLogin.mockResolvedValue({ status: "totp_required" });
    confirmOwnerTotp.mockResolvedValue({ id: "u-owner" });
  });

  it("advances to the authenticator step when the owner already has a credential", async () => {
    render(<OwnerSigninPanel labels={labels} nextPath="/owner" />);

    await signInWithCredentials();

    expect(await screen.findByText("Enter your authenticator code")).toBeInTheDocument();
    expect(ownerLogin).toHaveBeenCalledWith("owner@example.com", "correct-horse-1");
  });

  it("shows the pending secret and the setup link on a first-time enrolment", async () => {
    ownerLogin.mockResolvedValue({
      status: "totp_enroll_required",
      secret: "JBSWY3DPEHPK3PXP",
      otpAuthUri: "otpauth://totp/Okkhor:owner@example.com?secret=JBSWY3DPEHPK3PXP",
    });

    render(<OwnerSigninPanel labels={labels} nextPath="/owner" />);

    await signInWithCredentials();

    expect(await screen.findByText("JBSWY3DPEHPK3PXP")).toBeInTheDocument();
    expect(screen.getByText(/^otpauth:\/\/totp\//)).toBeInTheDocument();
  });

  it("lists the ten recovery codes once enrolment is confirmed", async () => {
    ownerLogin.mockResolvedValue({
      status: "totp_enroll_required",
      secret: "JBSWY3DPEHPK3PXP",
      otpAuthUri: "otpauth://totp/Okkhor:owner@example.com?secret=JBSWY3DPEHPK3PXP",
    });
    confirmOwnerEnrollment.mockResolvedValue({
      id: "u-owner",
      recoveryCodes: Array.from({ length: 10 }, (_, index) => `CODE${index}-XXXXX`),
    });

    render(<OwnerSigninPanel labels={labels} nextPath="/owner" />);

    await signInWithCredentials();
    await screen.findByText("JBSWY3DPEHPK3PXP");
    typeCode("123456");
    fireEvent.click(screen.getByRole("button", { name: "Confirm and continue" }));

    await waitFor(() => {
      expect(screen.getAllByRole("listitem")).toHaveLength(10);
    });
    expect(screen.getByText("CODE0-XXXXX")).toBeInTheDocument();
  });

  it("stays on the authenticator step and reports the failure after a wrong code", async () => {
    confirmOwnerTotp.mockRejectedValue(new Error("That code is not valid. Try again."));

    render(<OwnerSigninPanel labels={labels} nextPath="/owner" />);

    await signInWithCredentials();
    await screen.findByText("Enter your authenticator code");
    typeCode("000000");
    fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("That code is not valid. Try again.");
    expect(screen.getByText("Enter your authenticator code")).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it("sends the owner back to credentials after the attempt limit burns the handle", async () => {
    confirmOwnerTotp.mockRejectedValue(new Error("That code is not valid. Try again."));

    render(<OwnerSigninPanel labels={labels} nextPath="/owner" />);

    await signInWithCredentials();
    await screen.findByText("Enter your authenticator code");

    for (let attempt = 0; attempt < 5; attempt += 1) {
      typeCode("000000");
      fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));
      await waitFor(() => {
        expect(confirmOwnerTotp).toHaveBeenCalledTimes(attempt + 1);
      });
    }

    expect(await screen.findByLabelText("Password")).toBeInTheDocument();

    // P2-6: Re-entering credentials resets failedAttempts so the next single wrong code stays on TOTP
    await signInWithCredentials();
    expect(await screen.findByText("Enter your authenticator code")).toBeInTheDocument();
    typeCode("000000");
    fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));
    await waitFor(() => {
      expect(confirmOwnerTotp).toHaveBeenCalledTimes(6);
    });
    expect(screen.getByText("Enter your authenticator code")).toBeInTheDocument();
  });

  it("redeems a recovery code through the same owner endpoint and finishes the sign-in", async () => {
    confirmOwnerRecovery.mockResolvedValue({ id: "u-owner" });

    render(<OwnerSigninPanel labels={labels} nextPath="/owner" />);

    await signInWithCredentials();
    await screen.findByText("Enter your authenticator code");
    fireEvent.click(screen.getByRole("button", { name: "Use a recovery code instead" }));
    fireEvent.change(screen.getByLabelText("Recovery code"), {
      target: { value: "ABCDE-FGHIJ" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Redeem and sign in" }));

    await waitFor(() => {
      expect(confirmOwnerRecovery).toHaveBeenCalledWith("ABCDE-FGHIJ");
    });
    expect(replace).toHaveBeenCalledWith("/owner");
    expect(refresh).toHaveBeenCalled();
  });

  it("never offers a portal-selection step — a non-owner credential is just a failed sign-in", async () => {
    ownerLogin.mockRejectedValue(new Error("Invalid email or password."));

    render(<OwnerSigninPanel labels={labels} nextPath="/owner" />);

    await signInWithCredentials();

    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid email or password.");
    expect(screen.queryByText("Authenticator code")).not.toBeInTheDocument();
  });

  it("toggles password visibility between masked and plaintext on the credentials step (Finding #7)", async () => {
    render(<OwnerSigninPanel labels={labels} nextPath="/owner" />);

    const passwordInput = screen.getByLabelText("Password") as HTMLInputElement;
    expect(passwordInput.type).toBe("password");

    fireEvent.change(passwordInput, { target: { value: "super-secret-passphrase" } });

    const showToggle = screen.getByRole("button", { name: "Show password" });
    expect(showToggle).toHaveTextContent("Show");

    fireEvent.click(showToggle);
    expect(passwordInput.type).toBe("text");
    expect(passwordInput.value).toBe("super-secret-passphrase");

    const hideToggle = screen.getByRole("button", { name: "Hide password" });
    expect(hideToggle).toHaveTextContent("Hide");

    fireEvent.click(hideToggle);
    expect(passwordInput.type).toBe("password");
    expect(screen.getByRole("button", { name: "Show password" })).toHaveTextContent("Show");
  });
});

import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AdminSigninPanel, type AdminSigninPanelLabels } from "@/src/modules/identity/ui/admin-signin-panel";

const replace = vi.fn();
const refresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, refresh }),
}));

const login = vi.fn();
const confirmAdminTotp = vi.fn();
const confirmAdminRecovery = vi.fn();
const confirmTotpEnrollment = vi.fn();

vi.mock("@/src/modules/identity/client/session-client", () => ({
  login: (...args: unknown[]) => login(...args),
  confirmAdminTotp: (...args: unknown[]) => confirmAdminTotp(...args),
  confirmAdminRecovery: (...args: unknown[]) => confirmAdminRecovery(...args),
  confirmTotpEnrollment: (...args: unknown[]) => confirmTotpEnrollment(...args),
}));

vi.mock("@/src/modules/identity/ui/signin-sting", () => ({
  markSignInSting: vi.fn(),
}));

const labels: AdminSigninPanelLabels = {
  heading: "Administrator Sign-In",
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
  notAdmin: "This account is not an administrator. Use the standard sign-in screen.",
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
    target: { value: "admin@example.com" },
  });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct-horse-1" } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  });
}

describe("the admin sign-in panel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    confirmAdminTotp.mockResolvedValue({ id: "u-admin" });
    confirmAdminRecovery.mockResolvedValue({ id: "u-admin" });
  });

  it("presents the credential to the admin portal, not the member portal", async () => {
    login.mockResolvedValue({ status: "totp_required" });

    render(<AdminSigninPanel labels={labels} nextPath="/admin-console" />);

    await signInWithCredentials();

    await screen.findByText("Enter your authenticator code");
    expect(login).toHaveBeenCalledWith("admin@example.com", "correct-horse-1", "admin");
  });

  it("finishes the sign-in when the admin portal returns an authenticated session", async () => {
    // The dev-only `ADMIN_TOTP_BYPASS` completes the first factor, so the portal returns
    // `authenticated`. The panel must treat that as a completed sign-in, not a rejection
    // (regression for the `notAdmin` false positive on a legitimately signed-in admin).
    login.mockResolvedValue({ status: "authenticated", user: { id: "u-admin" } });

    render(<AdminSigninPanel labels={labels} nextPath="/admin-console" />);

    await signInWithCredentials();

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith("/admin-console");
    });
    expect(refresh).toHaveBeenCalled();
    expect(screen.queryByText(labels.notAdmin)).not.toBeInTheDocument();
  });

  it("advances to the authenticator step when the admin already has a credential", async () => {
    login.mockResolvedValue({ status: "totp_required" });

    render(<AdminSigninPanel labels={labels} nextPath="/admin-console" />);

    await signInWithCredentials();

    expect(await screen.findByText("Enter your authenticator code")).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it("shows the pending secret and the setup link on a first-time enrolment", async () => {
    login.mockResolvedValue({
      status: "totp_enroll_required",
      secret: "JBSWY3DPEHPK3PXP",
      otpAuthUri: "otpauth://totp/Okkhor:admin@example.com?secret=JBSWY3DPEHPK3PXP",
    });

    render(<AdminSigninPanel labels={labels} nextPath="/admin-console" />);

    await signInWithCredentials();

    expect(await screen.findByText("JBSWY3DPEHPK3PXP")).toBeInTheDocument();
    expect(screen.getByText(/^otpauth:\/\/totp\//)).toBeInTheDocument();
  });

  it("lists the ten recovery codes once enrolment is confirmed", async () => {
    login.mockResolvedValue({
      status: "totp_enroll_required",
      secret: "JBSWY3DPEHPK3PXP",
      otpAuthUri: "otpauth://totp/Okkhor:admin@example.com?secret=JBSWY3DPEHPK3PXP",
    });
    confirmTotpEnrollment.mockResolvedValue({
      user: { id: "u-admin" },
      recoveryCodes: Array.from({ length: 10 }, (_, index) => `CODE${index}-XXXXX`),
    });

    render(<AdminSigninPanel labels={labels} nextPath="/admin-console" />);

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
    login.mockResolvedValue({ status: "totp_required" });
    confirmAdminTotp.mockRejectedValue(new Error("That code is not valid. Try again."));

    render(<AdminSigninPanel labels={labels} nextPath="/admin-console" />);

    await signInWithCredentials();
    await screen.findByText("Enter your authenticator code");
    typeCode("000000");
    fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("That code is not valid. Try again.");
    expect(replace).not.toHaveBeenCalled();
  });

  it("redeems a recovery code through the admin endpoint and finishes the sign-in", async () => {
    login.mockResolvedValue({ status: "totp_required" });

    render(<AdminSigninPanel labels={labels} nextPath="/admin-console" />);

    await signInWithCredentials();
    await screen.findByText("Enter your authenticator code");
    fireEvent.click(screen.getByRole("button", { name: "Use a recovery code instead" }));
    fireEvent.change(screen.getByLabelText("Recovery code"), {
      target: { value: "ABCDE-FGHIJ" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Redeem and sign in" }));

    await waitFor(() => {
      expect(confirmAdminRecovery).toHaveBeenCalledWith("ABCDE-FGHIJ");
    });
    expect(replace).toHaveBeenCalledWith("/admin-console");
    expect(refresh).toHaveBeenCalled();
  });

  it("routes a member credential (step-up) to the not-an-administrator notice", async () => {
    login.mockResolvedValue({
      status: "step_up_required",
      destinations: { email: "member@example.com" },
    });

    render(<AdminSigninPanel labels={labels} nextPath="/admin-console" />);

    await signInWithCredentials();

    expect(await screen.findByRole("alert")).toHaveTextContent(labels.notAdmin);
    expect(replace).not.toHaveBeenCalled();
  });

  it("toggles password visibility between masked and plaintext (P2 #11)", () => {
    render(<AdminSigninPanel labels={labels} nextPath="/admin-console" />);

    const passwordInput = screen.getByLabelText("Password") as HTMLInputElement;
    expect(passwordInput.type).toBe("password");

    fireEvent.change(passwordInput, { target: { value: "admin-secret-1" } });

    const showToggle = screen.getByRole("button", { name: "Show password" });
    expect(showToggle).toHaveTextContent("Show");
    fireEvent.click(showToggle);

    expect(passwordInput.type).toBe("text");
    expect(passwordInput.value).toBe("admin-secret-1");

    const hideToggle = screen.getByRole("button", { name: "Hide password" });
    expect(hideToggle).toHaveTextContent("Hide");
    fireEvent.click(hideToggle);

    expect(passwordInput.type).toBe("password");
  });

  it("resets failedAttempts after burning the handle so a fresh sign-in gets a full 5-attempt budget (P2-6)", async () => {
    login.mockResolvedValue({ status: "totp_required" });
    confirmAdminTotp.mockRejectedValue(new Error("That code is not valid. Try again."));

    render(<AdminSigninPanel labels={labels} nextPath="/admin-console" />);

    await signInWithCredentials();
    await screen.findByText("Enter your authenticator code");

    for (let attempt = 0; attempt < 5; attempt += 1) {
      typeCode("000000");
      fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));
      await waitFor(() => {
        expect(confirmAdminTotp).toHaveBeenCalledTimes(attempt + 1);
      });
    }

    expect(await screen.findByLabelText("Password")).toBeInTheDocument();

    await signInWithCredentials();
    expect(await screen.findByText("Enter your authenticator code")).toBeInTheDocument();
    typeCode("000000");
    fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));
    await waitFor(() => {
      expect(confirmAdminTotp).toHaveBeenCalledTimes(6);
    });
    expect(screen.getByText("Enter your authenticator code")).toBeInTheDocument();
  });
});

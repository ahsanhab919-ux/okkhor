import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";

import { SIGNUP_EMAIL_STORAGE_KEY } from "@/src/modules/identity/domain/auth-navigation";
import {
  CredentialAuthPanel,
  type CredentialAuthPanelLabels,
  type SignupPlanOption,
} from "@/src/modules/identity/ui/credential-auth-panel";

const router = {
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
};

let searchParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useSearchParams: () => searchParams,
}));

const labels: CredentialAuthPanelLabels = {
  heading: "Sign In to Okkhor",
  lead: "Access your illuminated monographs, saved paths, and peer discussions.",
  forgotPassword: "Forgot Password?",
  orContinueWith: "Or continue with",
  orDivider: "OR",
  signUpTitle: "Create your account",
  useSignInCode: "Use a Sign-In Code",
  codeLead: "We'll email you a 6-digit code so you can sign in without a password.",
  newToArchive: "New to Okkhor?",
  createAccount: "Create an account",
  haveAccount: "Already have an account?",
  signIn: "Sign in",
  requestFailed: "Authentication request failed.",
  statusInitial: "Use your email address plus password for the backend-authenticated path.",
  sessionRestored: "Session restored for {name}.",
  sessionFound: "Active session found for {name}.",
  loginSuccess: "Login successful.",
  loginFailed: "Login failed.",
  registerSuccess: "Registration successful.",
  registerFailed: "Registration failed.",
  sessionCleared: "Session cleared.",
  continue: "Continue",
  logout: "Logout",
  fieldEmail: "Email address",
  fieldEmailOrPhone: "Email or mobile number",
  invalidEmailOrPhone: "Enter a valid email address or mobile number.",
  rememberMe: "Remember me",
  fieldDisplayName: "Display name",
  fieldPhoneOptional: "Phone number (optional)",
  fieldPassword: "Password",
  signingIn: "Signing In...",
  loginContinue: "Login and Continue",
  creatingAccount: "Creating Account...",
  registerContinue: "Register and Continue",
  emailStepHint: "Enter your email to continue.",
  passwordRequired: "Enter your password.",
  signInErrorAccount: "We couldn't sign in with {email}. Reset your password or try again.",
  signInRetry: "Try again",
  signup: {
    step: "Step {current} of {total}",
    planTitle: "Choose your plan",
    planGridTitle: "Choose the plan that's right for you",
    next: "Next",
    back: "Back",
    selectedPlan: "Your plan",
    changePlan: "Change",
    reassure: [
      "Cancel anytime — your access runs to the end of the term",
      "Stream on your phone, tablet, computer, and TV",
      "Switch or leave a plan whenever you like",
    ],
    mostPopular: "Most Popular",
    termAria: "Billing term",
    termNames: { monthly: "Monthly", quarterly: "Quarterly", annual: "Annual" },
    choosePlan: "Choose a paid plan",
  },
  unverified: {
    title: "Confirm your email to continue",
    lead: "Send a confirmation code to {email} to verify your email address.",
    verify: "Send confirmation code",
    createPassword: "Create a password instead",
    back: "Back to sign in",
  },
  reset: {
    title: "Reset your password",
    step1Lead: "Enter the email address on your account and we'll send a 6-digit reset code.",
    sendCode: "Send reset code",
    sending: "Sending...",
    step2Title: "Enter the reset code",
    step2Lead: "If the account exists, we sent a 6-digit code to the email address on file.",
    fieldCode: "Reset code",
    resend: "Resend code",
    resendIn: "Resend in {seconds}s",
    resent: "A new code is on its way.",
    changeEmail: "Change email",
    back: "Back",
    step3Title: "Choose a new password",
    step3Lead: "Pick a strong password you haven't used before.",
    fieldNewPassword: "New password",
    fieldConfirmPassword: "Confirm new password",
    show: "Show",
    hide: "Hide",
    strengthWeak: "Weak password",
    strengthFair: "Fair password",
    strengthStrong: "Strong password",
    strengthHint: "At least 8 characters, including a letter and a number.",
    mismatch: "The two passwords do not match.",
    submit: "Update password",
    updating: "Updating...",
    doneTitle: "Password updated",
    doneLead: "Your password has been changed.",
    doneCta: "Back to sign in",
    invalidEmail: "Enter a valid email address.",
    requestFailed: "Password reset request failed.",
    confirmFailed: "Password reset confirmation failed.",
  },
};

const plans: SignupPlanOption[] = [
  {
    tier: "mobile",
    term: "monthly",
    name: "Mobile",
    code: "ok-mobile-monthly",
    price: "৳349 / Monthly",
    rows: [{ label: "Signed-in devices", value: "1" }],
  },
  {
    tier: "mobile",
    term: "quarterly",
    name: "Mobile",
    code: "ok-mobile-quarterly",
    price: "৳949 / Quarterly",
    rows: [{ label: "Signed-in devices", value: "1" }],
  },
  {
    tier: "standard",
    term: "monthly",
    name: "Standard",
    code: "ok-standard-monthly",
    price: "৳549 / Monthly",
    rows: [{ label: "Signed-in devices", value: "2" }],
  },
  {
    tier: "premium",
    term: "monthly",
    name: "Premium",
    code: "ok-premium-monthly",
    price: "৳849 / Monthly",
    rows: [{ label: "Signed-in devices", value: "4" }],
  },
];

function resetBox(index: number) {
  return screen.getByLabelText(`Reset code ${index}`);
}

describe("CredentialAuthPanel reset wizard", () => {
  beforeEach(() => {
    searchParams = new URLSearchParams();
    router.push.mockReset();
    router.replace.mockReset();
    router.refresh.mockReset();
    vi.unstubAllGlobals();
  });

  it("advances from identify to verify with neutral copy and never renders a previewed token", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes("/api/auth/password-reset/request")) {
        return new Response(
          JSON.stringify({ accepted: true, resetTokenPreview: "654321" }),
          { status: 200 },
        );
      }

      return new Response(JSON.stringify({ error: { message: "no session" } }), { status: 401 });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<CredentialAuthPanel labels={labels} locale="en" panelId="credential-auth-panel" plans={plans} />);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });

    expect(screen.getByRole("button", { name: "Use a Sign-In Code" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Forgot Password?" }));
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "member@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send reset code" }));

    await waitFor(() => {
      expect(screen.getByText("Enter the reset code")).toBeInTheDocument();
    });
    expect(
      screen.getByText("If the account exists, we sent a 6-digit code to the email address on file."),
    ).toBeInTheDocument();

    for (let index = 1; index <= 6; index += 1) {
      expect(resetBox(index)).toHaveValue("");
    }

    // Every box is addressable (a unique id and name), not just the first.
    const boxIds = Array.from({ length: 6 }, (_, index) => resetBox(index + 1).id);
    expect(boxIds.every(Boolean)).toBe(true);
    expect(new Set(boxIds).size).toBe(6);

    expect(screen.queryByDisplayValue("654321")).not.toBeInTheDocument();
  });

  it("keeps the renew CTA disabled until the password passes policy and matches, then completes", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);

      if (url.includes("/api/auth/password-reset/request")) {
        return new Response(JSON.stringify({ accepted: true }), { status: 200 });
      }

      if (url.includes("/api/auth/password-reset/confirm")) {
        return new Response(JSON.stringify({ updated: true }), { status: 200 });
      }

      return new Response(JSON.stringify({ error: { message: "no session" } }), { status: 401 });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<CredentialAuthPanel labels={labels} locale="en" panelId="credential-auth-panel" plans={plans} />);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });

    fireEvent.click(screen.getByRole("button", { name: "Forgot Password?" }));
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "member@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send reset code" }));

    await waitFor(() => {
      expect(screen.getByText("Enter the reset code")).toBeInTheDocument();
    });

    fireEvent.paste(resetBox(1), { clipboardData: { getData: () => "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() => {
      expect(screen.getByText("Choose a new password")).toBeInTheDocument();
    });

    const updateButton = screen.getByRole("button", { name: "Update password" });
    expect(updateButton).toBeDisabled();

    // A weak password keeps it disabled.
    fireEvent.change(screen.getByLabelText("New password"), { target: { value: "short" } });
    expect(updateButton).toBeDisabled();

    // A policy-passing password that does not match the confirmation is still disabled, and shows
    // the mismatch reason.
    fireEvent.change(screen.getByLabelText("New password"), { target: { value: "Str0ngPass" } });
    fireEvent.change(screen.getByLabelText("Confirm new password"), { target: { value: "different1" } });
    expect(updateButton).toBeDisabled();
    expect(screen.getByText("The two passwords do not match.")).toBeInTheDocument();

    // Matching policy password enables the CTA.
    fireEvent.change(screen.getByLabelText("Confirm new password"), { target: { value: "Str0ngPass" } });
    expect(updateButton).toBeEnabled();

    fireEvent.click(updateButton);

    await waitFor(() => {
      expect(screen.getByText("Password updated")).toBeInTheDocument();
    });

    // Done → back to sign in, and the login password field is NOT pre-filled with the new password.
    fireEvent.click(screen.getByRole("button", { name: "Back to sign in" }));

    const loginPassword = screen.getByLabelText("Password");
    expect(loginPassword).toHaveValue("");
  });

  it("auto-signs in and lands on /archive after password reset confirmation", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);

      if (url.includes("/api/auth/password-reset/request")) {
        return new Response(JSON.stringify({ accepted: true }), { status: 200 });
      }

      if (url.includes("/api/auth/password-reset/confirm")) {
        return new Response(
          JSON.stringify({ success: true, status: "authenticated" }),
          { status: 200 },
        );
      }

      return new Response(JSON.stringify({ error: { message: "no session" } }), { status: 401 });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<CredentialAuthPanel labels={labels} locale="en" panelId="credential-auth-panel" plans={plans} />);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });

    fireEvent.click(screen.getByRole("button", { name: "Forgot Password?" }));
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "member@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send reset code" }));

    await waitFor(() => {
      expect(screen.getByText("Enter the reset code")).toBeInTheDocument();
    });

    fireEvent.paste(resetBox(1), { clipboardData: { getData: () => "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() => {
      expect(screen.getByText("Choose a new password")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText("New password"), { target: { value: "Str0ngPass" } });
    fireEvent.change(screen.getByLabelText("Confirm new password"), { target: { value: "Str0ngPass" } });
    fireEvent.click(screen.getByRole("button", { name: "Update password" }));

    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith("/archive");
    });
  });

  it("opens Create account with the landing email and a sign-in option", async () => {
    searchParams = new URLSearchParams("mode=signup&next=/home");
    sessionStorage.setItem(SIGNUP_EMAIL_STORAGE_KEY, "member@example.com");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401 })));

    render(<CredentialAuthPanel labels={labels} locale="en" panelId="credential-auth-panel" plans={plans} />);

    expect(screen.getByRole("heading", { name: "Create your account" })).toBeInTheDocument();
    expect(screen.getByLabelText("Email address")).toHaveValue("member@example.com");
    expect(sessionStorage.getItem(SIGNUP_EMAIL_STORAGE_KEY)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: labels.signIn }));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(screen.getByRole("heading", { name: labels.heading })).toBeInTheDocument();
    expect(screen.getByLabelText("Email or mobile number")).toHaveValue("member@example.com");
  });

  it("preserves the selected tier, term and destination through email verification", async () => {
    searchParams = new URLSearchParams("next=/scholar-verify");

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes("/api/auth/register")) {
        return new Response(JSON.stringify({ user: { id: "u-1" } }));
      }
      if (String(input) === "/api/auth/verify-email") {
        return new Response(JSON.stringify({ sent: true }));
      }

      return new Response(JSON.stringify({ error: { message: "no session" } }), { status: 401 });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<CredentialAuthPanel labels={labels} locale="en" panelId="credential-auth-panel" plans={plans} />);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });

    fireEvent.click(screen.getByRole("button", { name: "Create an account" }));

    // Step 1 — the reassurance interstitial, then the comparison grid.
    expect(screen.getByText("Choose your plan")).toBeInTheDocument();
    expect(screen.getByText("Step 1 of 3")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    expect(screen.getByText("Choose the plan that's right for you")).toBeInTheDocument();
    expect(screen.getByText("Most Popular")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Quarterly" }));
    fireEvent.click(screen.getByRole("radio", { name: /Mobile/ }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    // Step 2 — the account form, with the chosen plan carried over.
    expect(screen.getByText("Step 2 of 3")).toBeInTheDocument();
    expect(screen.getByText("Mobile")).toBeInTheDocument();
    expect(screen.getByText("৳949 / Quarterly")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "member@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Display name"), { target: { value: "Ahsan Habib" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "Str0ngPass" } });
    fireEvent.click(screen.getByRole("button", { name: "Register and Continue" }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledTimes(1));
    const verification = new URL(router.replace.mock.calls[0][0], "http://localhost");
    expect(verification.pathname).toBe("/auth/verify");
    expect(verification.searchParams.get("sent")).toBe("1");
    const destination = new URL(verification.searchParams.get("next")!, "http://localhost");
    expect(destination.pathname).toBe("/en/account/plan");
    expect(destination.searchParams.get("plan")).toBe("ok-mobile-quarterly");
    expect(destination.searchParams.get("next")).toBe("/scholar-verify");
  });

  it("offers the two ways out when the address is unproven, and opens the reset wizard", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes("/api/auth/login")) {
        return new Response(JSON.stringify({ status: "email_unverified" }), { status: 200 });
      }

      return new Response(JSON.stringify({ error: { message: "no session" } }), { status: 401 });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<CredentialAuthPanel labels={labels} locale="en" panelId="credential-auth-panel" plans={plans} />);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });

    fireEvent.change(screen.getByLabelText("Email or mobile number"), {
      target: { value: "member@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "Okkhor2026" } });
    fireEvent.click(screen.getByRole("button", { name: "Login and Continue" }));

    await waitFor(() => {
      expect(screen.getByText("Confirm your email to continue")).toBeInTheDocument();
    });
    expect(
      screen.getByText(
        "Send a confirmation code to member@example.com to verify your email address.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send confirmation code" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Create a password instead" }));

    await waitFor(() => {
      expect(screen.getByText("Reset your password")).toBeInTheDocument();
    });
  });

  it("routes a verified member with no active plan to the plan chooser", async () => {
    searchParams = new URLSearchParams("next=/library");

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes("/api/auth/login")) {
        return new Response(
          JSON.stringify({
            status: "authenticated",
            nextAction: "choose_plan",
            user: { id: "u-1" },
            tokenMeta: {},
          }),
          { status: 200 },
        );
      }

      return new Response(JSON.stringify({ error: { message: "no session" } }), { status: 401 });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<CredentialAuthPanel labels={labels} locale="en" panelId="credential-auth-panel" plans={plans} />);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });

    fireEvent.change(screen.getByLabelText("Email or mobile number"), {
      target: { value: "member@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "Okkhor2026" } });
    fireEvent.click(screen.getByRole("button", { name: "Login and Continue" }));

    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith("/en/account/plan?next=%2Flibrary");
    });
  });

  it("rejects a malformed address and a blank password in place, before any sign-in request", async () => {
    const requested: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      requested.push(String(input));
      return new Response(JSON.stringify({ error: { message: "no session" } }), { status: 401 });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<CredentialAuthPanel labels={labels} locale="en" panelId="credential-auth-panel" plans={plans} />);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });

    fireEvent.change(screen.getByLabelText("Email or mobile number"), { target: { value: "not-an-address" } });
    fireEvent.click(screen.getByRole("button", { name: "Login and Continue" }));

    // Both reasons sit under their own field, both fields read as invalid, and no credential
    // request leaves the client.
    expect(screen.getByText("Enter a valid email address or mobile number.")).toBeInTheDocument();
    expect(screen.getByText("Enter your password.")).toBeInTheDocument();
    expect(screen.getByLabelText("Email or mobile number")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Password")).toHaveAttribute("aria-invalid", "true");
    expect(requested.some((url) => url.includes("/api/auth/login"))).toBe(false);

    // Typing clears the reason and the invalid mark.
    fireEvent.change(screen.getByLabelText("Email or mobile number"), {
      target: { value: "member@example.com" },
    });
    expect(screen.queryByText("Enter a valid email address or mobile number.")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Email or mobile number")).not.toHaveAttribute("aria-invalid");
  });

  it("names the account and offers the recovery paths when the credentials are refused", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes("/api/auth/login")) {
        return new Response(JSON.stringify({ error: { message: "Invalid email or password." } }), {
          status: 401,
        });
      }

      return new Response(JSON.stringify({ error: { message: "no session" } }), { status: 401 });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<CredentialAuthPanel labels={labels} locale="en" panelId="credential-auth-panel" plans={plans} />);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });

    fireEvent.change(screen.getByLabelText("Email or mobile number"), {
      target: { value: "member@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "wrong-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Login and Continue" }));

    // The server's own account-agnostic line is preserved verbatim…
    await waitFor(() => {
      expect(screen.getByText("Invalid email or password.")).toBeInTheDocument();
    });
    // …and the panel names the address that was tried and lists both ways out.
    expect(
      screen.getByText(
        "We couldn't sign in with member@example.com. Reset your password or try again.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reset your password" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Forgot Password?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();

    // Clicking "Reset your password" inside the alert switches to the reset wizard keeping the email.
    fireEvent.click(screen.getByRole("button", { name: "Reset your password" }));
    expect(screen.getByRole("heading", { name: "Reset your password" })).toBeInTheDocument();
    expect(screen.getByLabelText("Email address")).toHaveValue("member@example.com");
  });

  it("toggles password visibility on Sign In and Sign Up", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 401 }));
    vi.stubGlobal("fetch", fetchMock);

    render(<CredentialAuthPanel labels={labels} locale="en" panelId="credential-auth-panel" plans={plans} />);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });

    const signInPassword = screen.getByLabelText("Password");
    expect(signInPassword).toHaveAttribute("type", "password");
    fireEvent.click(screen.getByRole("button", { name: "Show" }));
    expect(signInPassword).toHaveAttribute("type", "text");
    fireEvent.click(screen.getByRole("button", { name: "Hide" }));
    expect(signInPassword).toHaveAttribute("type", "password");

    // Sign Up password field also toggles Show / Hide.
    fireEvent.click(screen.getByRole("button", { name: "Create an account" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "member@example.com" },
    });
    const signUpPassword = screen.getByLabelText("Password");
    expect(signUpPassword).toHaveAttribute("type", "password");
    fireEvent.click(screen.getByRole("button", { name: "Show" }));
    expect(signUpPassword).toHaveAttribute("type", "text");
  });

  it("supports mobile login, rememberMe toggle, and multi-profile redirect", async () => {
    searchParams = new URLSearchParams("next=/library");
    let loginBody: Record<string, unknown> | undefined;

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes("/api/auth/login")) {
        loginBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        return new Response(
          JSON.stringify({
            status: "authenticated",
            user: { id: "u-1" },
            profileCount: 3,
          }),
          { status: 200 },
        );
      }

      return new Response(JSON.stringify({ error: { message: "no session" } }), { status: 401 });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<CredentialAuthPanel labels={labels} locale="en" panelId="credential-auth-panel" plans={plans} />);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });

    const rememberCheckbox = screen.getByLabelText("Remember me");
    expect(rememberCheckbox).toBeChecked();
    fireEvent.click(rememberCheckbox);
    expect(rememberCheckbox).not.toBeChecked();

    fireEvent.change(screen.getByLabelText("Email or mobile number"), {
      target: { value: "01712345678" },
    });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "Okkhor2026" } });
    fireEvent.click(screen.getByRole("button", { name: "Login and Continue" }));

    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith("/en/profiles?next=%2Flibrary");
    });
    expect(loginBody).toMatchObject({
      email: "01712345678",
      identifier: "01712345678",
      rememberMe: false,
    });
  });

  it("completes the 2-step passwordless Sign-In Code flow", async () => {
    let confirmBody: Record<string, unknown> | undefined;

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/api/auth/login-code/request")) {
        return new Response(JSON.stringify({ accepted: true, message: "Code sent" }), { status: 200 });
      }
      if (url.includes("/api/auth/login-code/confirm")) {
        confirmBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        return new Response(
          JSON.stringify({
            status: "authenticated",
            user: { id: "u-1" },
            profileCount: 1,
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ error: { message: "no session" } }), { status: 401 });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<CredentialAuthPanel labels={labels} locale="en" panelId="credential-auth-panel" plans={plans} />);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });

    fireEvent.click(screen.getByRole("button", { name: "Use a Sign-In Code" }));
    fireEvent.change(screen.getByLabelText("Email or mobile number"), {
      target: { value: "member@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send Sign-In Code" }));

    await waitFor(() => {
      expect(screen.getByText("Enter your sign-in code")).toBeInTheDocument();
    });

    fireEvent.paste(screen.getByLabelText("Sign-in code 1"), {
      clipboardData: { getData: () => "654321" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Login and Continue" }));

    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith("/archive");
    });
    expect(confirmBody).toEqual({
      identifier: "member@example.com",
      code: "654321",
      rememberMe: true,
    });
  });
});

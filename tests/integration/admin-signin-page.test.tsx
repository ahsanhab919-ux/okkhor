import React from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";

import AdminSigninPage from "@/app/(staff)/auth/admin/page";
import { renderServer } from "@/tests/support/render-server";

const router = {
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
};

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(),
}));

function user() {
  return {
    id: "u-admin",
    email: "admin@example.com",
    displayName: "Archive Admin",
    locale: "en",
    accountKind: "staff",
    staffTier: "admin",
    roles: [],
    createdAt: "2026-07-18T00:00:00.000Z",
    updatedAt: "2026-07-18T00:00:00.000Z",
    passwordUpdatedAt: "2026-07-18T00:00:00.000Z",
  };
}

function fillCode(label: string, code: string) {
  code.split("").forEach((digit, index) => {
    fireEvent.change(screen.getByLabelText(`${label} ${index + 1}`), { target: { value: digit } });
  });
}

describe("AdminSigninPage", () => {
  beforeEach(() => {
    router.replace.mockReset();
    router.refresh.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders the administrator credential form", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("no call")));

    await renderServer(AdminSigninPage({ searchParams: Promise.resolve({}) }));

    expect(screen.getByText("Administrator Sign-In")).toBeInTheDocument();
    expect(screen.getByLabelText("Email address")).toBeInTheDocument();
  });

  it("walks a first-time admin from enrolment to the recovery codes and into the console", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: "totp_enroll_required",
            secret: "JBSWY3DPEHPK3PXP",
            otpAuthUri: "otpauth://totp/Okkhor:admin@example.com?secret=JBSWY3DPEHPK3PXP",
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: "authenticated",
            user: user(),
            recoveryCodes: ["AAAAA-BBBBB", "CCCCC-DDDDD"],
          }),
          { status: 200 },
        ),
      );

    vi.stubGlobal("fetch", fetchMock);

    await renderServer(AdminSigninPage({ searchParams: Promise.resolve({ next: "/admin" }) }));

    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "admin@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "Okkhor2026" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() => {
      expect(screen.getByText("Set up your authenticator")).toBeInTheDocument();
    });
    expect(screen.getByText("JBSWY3DPEHPK3PXP")).toBeInTheDocument();

    fillCode("Authenticator code", "123456");
    fireEvent.click(screen.getByRole("button", { name: "Confirm and continue" }));

    await waitFor(() => {
      expect(screen.getByText("AAAAA-BBBBB")).toBeInTheDocument();
    });
    expect(screen.getByText("CCCCC-DDDDD")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Continue to the console" }));

    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith("/admin");
    });
    expect(router.refresh).toHaveBeenCalled();
  });

  it("shows the authenticator step for an already-enrolled admin", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ status: "totp_required" }), { status: 200 }),
    );

    vi.stubGlobal("fetch", fetchMock);

    await renderServer(AdminSigninPage({ searchParams: Promise.resolve({}) }));

    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "admin@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "Okkhor2026" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() => {
      expect(screen.getByText("Enter your authenticator code")).toBeInTheDocument();
    });
  });
});

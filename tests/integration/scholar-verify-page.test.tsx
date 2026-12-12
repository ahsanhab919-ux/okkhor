import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";

import ScholarVerifyPage from "@/app/(site)/[locale]/scholar-verify/page";
import { t } from "@/src/modules/experience/i18n";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import type { AccessClaims, UserRole } from "@/src/modules/identity/domain/auth-types";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { resetMembershipStoreForTesting } from "@/src/modules/membership/infrastructure/membership-store";
import { resetNotificationStoreForTesting } from "@/src/modules/notifications/infrastructure/notification-store";
import { resetSettingsStoreForTesting } from "@/src/modules/settings/infrastructure/settings-store";
import {
  createMyApplication,
  saveMyApplication,
} from "@/src/modules/verification/application/verification-service";
import { resetVerificationStoreForTesting } from "@/src/modules/verification/infrastructure/verification-store";
import { VerificationForm } from "@/src/modules/verification/ui/verification-form";
import { renderServer } from "@/tests/support/render-server";

const cookieState = vi.hoisted(() => ({
  accessToken: undefined as string | undefined,
  locale: undefined as string | undefined,
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      if (name === "okkhor_locale") {
        return cookieState.locale ? { name, value: cookieState.locale } : undefined;
      }

      return cookieState.accessToken ? { name, value: cookieState.accessToken } : undefined;
    },
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/scholar-verify",
}));

function sessionUser(roles: UserRole[], id: string) {
  return {
    id,
    phoneNumber: "+8801712345678",
    displayName: "Dr. Nadia Islam",
    locale: "bn-BD",
    roles,
    createdAt: "2026-07-18T00:00:00.000Z",
    updatedAt: "2026-07-18T00:00:00.000Z",
    passwordUpdatedAt: "2026-07-18T00:00:00.000Z",
  };
}

/** A member-learner's access claims for the applicant-pathed verification use cases. */
function learnerClaims(sub: string): AccessClaims {
  return {
    sub,
    sessionId: "s-" + sub,
    emailVerified: true,
    aud: "member",
    roles: ["learner"],
    type: "access",
  };
}

async function signInAs(roles: UserRole[]): Promise<string> {
  const result = await provisionUser({
    email: "member-01712345678@example.com",
    phoneNumber: "01712345678",
    displayName: "Dr. Nadia Islam",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles,
  });

  cookieState.accessToken = result.tokens.accessToken;

  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ user: sessionUser(roles, result.user.id), sessionId: "sess-12345678" }), {
        status: 200,
      }),
    ),
  );

  return result.user.id;
}

const COMPLETE_INPUT = {
  displayName: "Dr. Nadia Islam",
  degrees: [{ degreeType: "PhD", institution: "University of Dhaka", year: "2018" }],
  affiliations: [{ role: "Associate Professor", organization: "CRMH", since: "2021" }],
  portfolio: "Archive Cities of the Bay (2024)",
  specializations: ["history of science"],
  languages: ["bn", "en"],
};

describe("ScholarVerifyPage", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetVerificationStoreForTesting();
    resetMembershipStoreForTesting();
    resetNotificationStoreForTesting();
    resetSettingsStoreForTesting();
    cookieState.accessToken = undefined;
    cookieState.locale = undefined;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders the credentials form for a signed-in applicant with no application yet", async () => {
    await signInAs(["learner"]);

    await renderServer(ScholarVerifyPage({ params: Promise.resolve({ locale: "en" }) }));

    expect(await screen.findByText(/Provide verifiable evidence of academic and professional authority/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Scholars/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Display name/i)).toHaveValue("Dr. Nadia Islam");
    expect(screen.getByRole("button", { name: /Submit for Review/i })).toBeInTheDocument();
  });

  it("renders the verification page in Bangla for the bn locale", async () => {
    await signInAs(["learner"]);

    cookieState.locale = "bn";

    await renderServer(ScholarVerifyPage({ params: Promise.resolve({ locale: "bn" }) }));

    expect(
      await screen.findByRole("heading", { name: t("bn", "identity.scholarVerify.title") }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: t("en", "identity.scholarVerify.title") }),
    ).toBeNull();
  });

  it("offers the review queue to an admin", async () => {
    await signInAs(["admin"]);

    await renderServer(ScholarVerifyPage({ params: Promise.resolve({ locale: "en" }) }));

    expect(await screen.findByRole("link", { name: /Open the review queue/i })).toHaveAttribute(
      "href",
      "/admin-console/scholars",
    );
  });

  it("shows the Faculty Privileges card beside the application form", async () => {
    await signInAs(["learner"]);

    await renderServer(ScholarVerifyPage({ params: Promise.resolve({ locale: "en" }) }));

    expect(await screen.findByRole("heading", { name: /Faculty Privileges/i })).toBeInTheDocument();
    expect(screen.getByText(/Publishing Rights/i)).toBeInTheDocument();
    expect(screen.getByText(/Journal Club Hosting/i)).toBeInTheDocument();
    expect(screen.getByText(/Verified Standing/i)).toBeInTheDocument();
  });

  it("freezes a submitted application so the applicant can no longer edit it", async () => {
    const userId = await signInAs(["learner"]);
    const actor = { id: userId, roles: ["learner" as UserRole], claims: learnerClaims(userId) };
    const created = await createMyApplication(actor, COMPLETE_INPUT);
    await saveMyApplication(actor, { status: "submitted", updatedAt: created.updatedAt });

    await renderServer(ScholarVerifyPage({ params: Promise.resolve({ locale: "en" }) }));

    expect(await screen.findByRole("heading", { name: /Application submitted/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Submit for Review/i })).toBeNull();
  });

  it("keeps the submit path wired to the unchanged create endpoint", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ application: {} }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);

    render(<VerificationForm application={null} defaultDisplayName="" />);

    fireEvent.change(screen.getByLabelText(/Display name/i), { target: { value: "Dr. Nadia Islam" } });
    fireEvent.click(screen.getByRole("button", { name: /Submit for Review/i }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/verification/application",
        expect.objectContaining({
          method: "POST",
          body: expect.stringContaining('"status":"submitted"'),
        }),
      ),
    );
  });

  it("keeps the draft-save path wired to the unchanged update endpoint with the stored updatedAt", async () => {
    const userId = await signInAs(["learner"]);
    const actor = { id: userId, roles: ["learner" as UserRole], claims: learnerClaims(userId) };
    const created = await createMyApplication(actor, COMPLETE_INPUT);

    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ application: created }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    render(<VerificationForm application={created} defaultDisplayName={created.displayName} />);

    fireEvent.click(screen.getByRole("button", { name: /Save Draft/i }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/verification/application",
        expect.objectContaining({
          method: "PATCH",
          body: expect.stringContaining(`"updatedAt":"${created.updatedAt}"`),
        }),
      ),
    );
  });
});

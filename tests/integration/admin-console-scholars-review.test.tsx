import React from "react";
import { screen } from "@testing-library/react";
import { vi } from "vitest";

import AdminConsoleScholarDetailPage from "@/app/(staff)/admin-console/scholars/[id]/page";
import { provisionUser, refreshUserSession } from "@/src/modules/identity/application/auth-service";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import {
  getStaffScopeRepository,
  resetStaffScopeRepositoryForTesting,
} from "@/src/modules/identity/infrastructure/staff-scope-repository";
import type {
  ScholarVerification,
  VerificationStatus,
} from "@/src/modules/verification/domain/verification-types";
import {
  getMemoryVerificationRepository,
  resetVerificationStoreForTesting,
} from "@/src/modules/verification/infrastructure/verification-store";
import { renderServer } from "@/tests/support/render-server";

const cookieState = vi.hoisted(() => ({ accessToken: undefined as string | undefined }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      cookieState.accessToken ? { name, value: cookieState.accessToken } : undefined,
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/admin-console/scholars",
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

async function signInAsAdmin(): Promise<void> {
  const grant = await provisionUser({
    email: "member-01712345678@example.com",
    phoneNumber: "01712345678",
    displayName: "Ahsan Habib",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: [],
    accountKind: "staff",
    staffTier: "admin",
  });

  // The scholar review detail is `hasScope(claims, "scholar-review")` (Task 15); grant, then
  // re-mint the session so its claims carry the scope.
  await getStaffScopeRepository().grantScope({
    userId: grant.user.id,
    scope: "scholar-review",
    grantedBy: grant.user.id,
  });

  const refreshed = await refreshUserSession(grant.tokens.refreshToken, {
    deviceHash: hashDeviceId(grant.deviceToken!),
  });

  cookieState.accessToken = refreshed.tokens.accessToken;
}

async function seedApplication(id: string, status: VerificationStatus) {
  await getMemoryVerificationRepository().create({
    id,
    applicantId: `u-${id}`,
    status,
    displayName: "Dr. Ariful Haque",
    degrees: [
      { degreeType: "PhD", institution: "University of Dhaka", year: "2018", evidenceUrl: "https://example.com/degree" },
    ],
    affiliations: [{ role: "Professor", organization: "Barendra Research Museum", since: "2019" }],
    portfolio: "Archive Cities of the Bay (2024)",
    specializations: ["history of science"],
    languages: ["bn", "en"],
    createdAt: "2026-04-01T00:00:00.000Z",
    updatedAt: "2026-04-01T00:00:00.000Z",
  } satisfies ScholarVerification);
}

async function renderDetail(id: string) {
  return renderServer(AdminConsoleScholarDetailPage({ params: Promise.resolve({ id }) }));
}

describe("admin console scholar verification detail", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetVerificationStoreForTesting();
    resetStaffScopeRepositoryForTesting();
    cookieState.accessToken = undefined;
  });

  it("renders the dossier with the approve / reject decision inside the console shell", async () => {
    await signInAsAdmin();
    await seedApplication("s1", "submitted");

    await renderDetail("s1");

    expect(await screen.findByRole("heading", { name: "Dr. Ariful Haque" })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 }).closest("section")?.className).toContain(
      "border-b",
    );
    expect(screen.getByText(/University of Dhaka/)).toBeInTheDocument();
    expect(screen.getByText(/Barendra Research Museum/)).toBeInTheDocument();
    expect(screen.getByText("Archive Cities of the Bay (2024)")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to the queue" })).toHaveAttribute(
      "href",
      "/admin-console/scholars",
    );

    // A submitted application can still be approved or rejected.
    expect(screen.getByRole("button", { name: "Approve and grant scholar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reject" })).toBeInTheDocument();
  });

  it("marks a decided application as no longer reviewable", async () => {
    await signInAsAdmin();
    await seedApplication("s1", "approved");

    await renderDetail("s1");

    expect(await screen.findByText("This application has already been decided.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve and grant scholar" })).toBeNull();
  });

  it("returns not-found for an unknown application", async () => {
    await signInAsAdmin();

    await expect(renderDetail("missing")).rejects.toThrow("NEXT_NOT_FOUND");
  });
});

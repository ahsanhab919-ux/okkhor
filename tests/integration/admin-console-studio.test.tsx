import React from "react";
import { screen } from "@testing-library/react";
import { vi } from "vitest";

import AdminConsoleAiPage from "@/app/(staff)/admin-console/ai/page";
import AdminConsoleCurriculumPage from "@/app/(staff)/admin-console/curriculum/page";
import AdminConsoleMembershipPaymentsPage from "@/app/(staff)/admin-console/membership-payments/page";
import AdminConsoleVideoPage from "@/app/(staff)/admin-console/video/page";
import { createCurriculumUnit } from "@/src/modules/curriculum/application/curriculum-service";
import { resetCurriculumStoreForTesting } from "@/src/modules/curriculum/infrastructure/curriculum-store";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import type { MembershipPayment } from "@/src/modules/membership/domain/membership-types";
import {
  getMemoryMembershipRepository,
  resetMembershipStoreForTesting,
} from "@/src/modules/membership/infrastructure/membership-store";
import { createVideoProduction } from "@/src/modules/video/application/video-service";
import { resetVideoStoreForTesting } from "@/src/modules/video/infrastructure/video-store";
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
  usePathname: () => "/admin-console/curriculum",
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

const CONFIRMED_PAYMENT: MembershipPayment = {
  id: "pay-1",
  userId: "user-1",
  provider: "bkash",
  providerReference: "bkash-ref-1",
  planCode: "monthly",
  amountMinor: 29900,
  currency: "BDT",
  accessDays: 30,
  status: "confirmed",
  gatewayPaymentId: "GW-1",
  gatewayTrxId: "TRX-1",
  confirmedAt: "2026-01-01T00:05:00.000Z",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:05:00.000Z",
};

async function signInAsAdmin(): Promise<string> {
  const result = await provisionUser({
    email: "member-01712345678@example.com",
    phoneNumber: "01712345678",
    displayName: "Ahsan Habib",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: ["admin"],
  });

  cookieState.accessToken = result.tokens.accessToken;

  return result.user.id;
}

describe("admin console studio surfaces", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetCurriculumStoreForTesting();
    resetVideoStoreForTesting();
    resetMembershipStoreForTesting();
    cookieState.accessToken = undefined;
  });

  it("renders the curriculum console with a curated unit", async () => {
    const adminId = await signInAsAdmin();

    await createCurriculumUnit(
      { id: adminId, roles: ["admin"] },
      { title: "Force and Motion", level: "class-9", subject: "Science" },
    );

    await renderServer(AdminConsoleCurriculumPage());

    expect(
      await screen.findByRole("heading", { name: "Curriculum Control" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Add unit/i })).toBeInTheDocument();
    expect(screen.getByText("Force and Motion")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publish Force and Motion" })).toBeInTheDocument();
  });

  it("renders the video studio with a production", async () => {
    const adminId = await signInAsAdmin();

    await createVideoProduction(
      { id: adminId, roles: ["admin"] },
      { title: "Quantum states, explained", language: "bn", format: "landscape" },
    );

    await renderServer(AdminConsoleVideoPage());

    expect(await screen.findByRole("heading", { name: "Video Studio" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Create production/i })).toBeInTheDocument();
    expect(screen.getByText("Quantum states, explained")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Start production Quantum states, explained" }),
    ).toBeInTheDocument();
  });

  it("renders the membership payments ledger with a refund action", async () => {
    await signInAsAdmin();
    await getMemoryMembershipRepository().createPayment(CONFIRMED_PAYMENT);

    await renderServer(AdminConsoleMembershipPaymentsPage());

    expect(
      await screen.findByRole("heading", { name: "Membership Payments" }),
    ).toBeInTheDocument();
    expect(screen.getByText("BDT 299.00")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refund bkash-ref-1" })).toBeInTheDocument();
  });

  it("renders the read-only AI summarization surface", async () => {
    await signInAsAdmin();

    await renderServer(AdminConsoleAiPage());

    expect(await screen.findByRole("heading", { name: "AI Summarization" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Provider" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Summary coverage" })).toBeInTheDocument();
    expect(screen.getByText("Total items")).toBeInTheDocument();
  });

  it("redirects a non-administrator to the auth page", async () => {
    const result = await provisionUser({
      email: "member-01712345678@example.com",
      phoneNumber: "01712345678",
      displayName: "Ahsan Habib",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["learner"],
    });

    cookieState.accessToken = result.tokens.accessToken;

    await expect(renderServer(AdminConsoleCurriculumPage())).rejects.toThrow("NEXT_REDIRECT:/auth");
  });
});

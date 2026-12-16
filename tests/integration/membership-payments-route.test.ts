import { NextRequest } from "next/server";

import { GET as membershipPaymentsRoute } from "@/app/api/membership/payments/route";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import { resetMembershipStoreForTesting } from "@/src/modules/membership/infrastructure/membership-store";
import type { MembershipPayment } from "@/src/modules/membership/domain/membership-types";

const PAYMENTS = "http://localhost/api/membership/payments";

function paymentsRequest(query: string, token?: string) {
  const request = new NextRequest(`${PAYMENTS}?${query}`);

  if (token) {
    request.cookies.set(ACCESS_TOKEN_COOKIE, token);
  }

  return request;
}

async function learner() {
  return provisionUser({
    email: "member-01710000013@example.com",
    phoneNumber: "01710000013",
    displayName: "Viewer",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: ["learner"],
  });
}

function payment(userId: string, index: number): MembershipPayment {
  return {
    id: `pay-${index}`,
    userId,
    provider: "bkash",
    providerReference: `ref-${index}`,
    planCode: "standard-monthly",
    amountMinor: 34900,
    currency: "BDT",
    status: "confirmed",
    confirmedAt: `2026-03-0${index}T10:00:00.000Z`,
    createdAt: `2026-03-0${index}T09:59:00.000Z`,
    updatedAt: `2026-03-0${index}T10:00:00.000Z`,
  };
}

describe("membership payments route", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetMembershipStoreForTesting();
  });

  it("rejects a signed-out caller with 401", async () => {
    const response = await membershipPaymentsRoute(paymentsRequest("limit=1"));
    const payload = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(401);
    expect(payload.error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("serves one page of the caller's own history with a resuming cursor", async () => {
    const session = await learner();
    const repo = getMembershipRepository();
    await repo.createPayment(payment(session.user.id, 1));
    await repo.createPayment(payment(session.user.id, 2));
    await repo.createPayment(payment(session.user.id, 3));

    const response = await membershipPaymentsRoute(
      paymentsRequest("limit=2&locale=en", session.tokens.accessToken),
    );
    const payload = (await response.json()) as {
      rows: { id: string }[];
      nextCursor: { createdAt: string; id: string } | null;
    };

    expect(response.status).toBe(200);
    expect(payload.rows.map((row) => row.id)).toEqual(["pay-3", "pay-2"]);
    expect(payload.nextCursor).toEqual({ createdAt: "2026-03-02T09:59:00.000Z", id: "pay-2" });
  });

  it("ends the page with a null cursor when the last page is short", async () => {
    const session = await learner();
    await getMembershipRepository().createPayment(payment(session.user.id, 1));

    const response = await membershipPaymentsRoute(
      paymentsRequest("limit=2&locale=en", session.tokens.accessToken),
    );
    const payload = (await response.json()) as {
      rows: { id: string }[];
      nextCursor: { createdAt: string; id: string } | null;
    };

    expect(payload.rows.map((row) => row.id)).toEqual(["pay-1"]);
    expect(payload.nextCursor).toBeNull();
  });

  it("clamps a fractional limit up to one row so the cursor never reads an empty page", async () => {
    const session = await learner();
    const repo = getMembershipRepository();
    await repo.createPayment(payment(session.user.id, 1));
    await repo.createPayment(payment(session.user.id, 2));

    const response = await membershipPaymentsRoute(
      paymentsRequest("limit=0.5&locale=en", session.tokens.accessToken),
    );
    const payload = (await response.json()) as {
      rows: { id: string }[];
      nextCursor: { createdAt: string; id: string } | null;
    };

    expect(response.status).toBe(200);
    expect(payload.rows.map((row) => row.id)).toEqual(["pay-2"]);
    expect(payload.nextCursor).toEqual({ createdAt: "2026-03-02T09:59:00.000Z", id: "pay-2" });
  });
});

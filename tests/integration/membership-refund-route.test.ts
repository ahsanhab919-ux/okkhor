import { NextRequest } from "next/server";
import { vi } from "vitest";

import { POST as refundRoute } from "@/app/api/admin/membership-payments/[id]/refund/route";
import { provisionUser, refreshUserSession } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import type { UserRole } from "@/src/modules/identity/domain/auth-types";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import {
  getStaffScopeRepository,
  resetStaffScopeRepositoryForTesting,
} from "@/src/modules/identity/infrastructure/staff-scope-repository";
import type { MembershipPayment } from "@/src/modules/membership/domain/membership-types";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import { resetMembershipStoreForTesting } from "@/src/modules/membership/infrastructure/membership-store";
import { resetBkashTokenCacheForTesting } from "@/src/modules/membership/infrastructure/providers/bkash-provider";

const REFUND_URL = "http://localhost/api/admin/membership-payments/pay-1/refund";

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

async function tokenFor(roles: UserRole[]): Promise<string> {
  const isAdmin = roles.includes("admin");
  return (
    await provisionUser({
      email: isAdmin ? "refund-admin@example.com" : "refund-member@example.com",
      phoneNumber: isAdmin ? "01710000099" : "01710000098",
      displayName: isAdmin ? "Operator" : "Member",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles,
    })
  ).tokens.accessToken;
}

/**
 * A staff administrator holding the `membership-admin` scope. Task 15 replaced the all-or-nothing
 * admin role check with a staff audience + scope check, so a staff principal must be granted
 * `membership-admin` and its session re-minted for the access token's claims to carry the scope.
 */
async function adminPersona(phoneNumber: string): Promise<string> {
  const grant = await provisionUser({
    email: "staff-" + phoneNumber + "@example.com",
    phoneNumber,
    displayName: "Staff Administrator",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: [],
    accountKind: "staff",
    staffTier: "admin",
  });

  await getStaffScopeRepository().grantScope({
    userId: grant.user.id,
    scope: "membership-admin",
    grantedBy: grant.user.id,
  });

  const refreshed = await refreshUserSession(grant.tokens.refreshToken, {
    deviceHash: hashDeviceId(grant.deviceToken!),
  });

  return refreshed.tokens.accessToken;
}

function refundRequest(token?: string, body: unknown = { reason: "duplicate" }): NextRequest {
  const request = new NextRequest(REFUND_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (token) {
    request.cookies.set(ACCESS_TOKEN_COOKIE, token);
  }

  return request;
}

function context(id = "pay-1") {
  return { params: Promise.resolve({ id }) };
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("membership refund route", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetMembershipStoreForTesting();
    resetBkashTokenCacheForTesting();
    resetStaffScopeRepositoryForTesting();
  });

  afterEach(() => {
    delete process.env.BKASH_USERNAME;
    delete process.env.BKASH_PASSWORD;
    delete process.env.BKASH_APP_KEY;
    delete process.env.BKASH_APP_SECRET;
    vi.restoreAllMocks();
  });

  it("rejects a signed-out caller with 401", async () => {
    const response = await refundRoute(refundRequest(), context());
    const payload = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(401);
    expect(payload.error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("refuses a non-admin caller with 403", async () => {
    const token = await tokenFor(["learner"]);
    const response = await refundRoute(refundRequest(token), context());
    const payload = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(403);
    expect(payload.error.code).toBe("MEMBERSHIP_FORBIDDEN");
  });

  it("returns 404 for an unknown payment", async () => {
    const token = await adminPersona("01710000097");
    const response = await refundRoute(refundRequest(token), context("missing"));
    const payload = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(404);
    expect(payload.error.code).toBe("MEMBERSHIP_NOT_FOUND");
  });

  it("returns 400 for a payment that is not confirmed", async () => {
    await getMembershipRepository().createPayment({ ...CONFIRMED_PAYMENT, status: "pending" });
    const token = await adminPersona("01710000097");
    const response = await refundRoute(refundRequest(token), context());
    const payload = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(400);
    expect(payload.error.code).toBe("MEMBERSHIP_VALIDATION_FAILED");
  });

  it("refunds a confirmed payment through the gateway", async () => {
    process.env.BKASH_USERNAME = "user";
    process.env.BKASH_PASSWORD = "pass";
    process.env.BKASH_APP_KEY = "key";
    process.env.BKASH_APP_SECRET = "secret";
    await getMembershipRepository().createPayment(CONFIRMED_PAYMENT);

    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const path = String(url).replace(/^.*\/tokenized\/checkout/, "");

      if (path === "/token/grant") {
        return jsonResponse({ statusCode: "0000", id_token: "tok-1", expires_in: 3600 });
      }
      if (path === "/payment/refund") {
        return jsonResponse({ statusCode: "0000", trxID: "REF-1", amount: "299.00", currency: "BDT" });
      }

      return jsonResponse({ statusCode: "9999" }, 404);
    });

    const token = await adminPersona("01710000097");
    const response = await refundRoute(refundRequest(token), context());
    const payload = (await response.json()) as { payment: MembershipPayment };

    expect(response.status).toBe(200);
    expect(payload.payment.status).toBe("refunded");
    expect(payload.payment.refundReference).toBe("REF-1");
    expect((await getMembershipRepository().getPaymentById("pay-1"))?.status).toBe("refunded");
  });
});

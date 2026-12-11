import { NextRequest } from "next/server";

import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import type { UserRole } from "@/src/modules/identity/domain/auth-types";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { resetPayoutStoreForTesting } from "@/src/modules/payouts/infrastructure/payout-store";

import { GET as listPayoutsRoute, POST as requestPayoutRoute } from "@/app/api/payouts/route";

const BASE = "http://localhost/api/payouts";

type PayoutPayload = {
  request: { id: string; scholarId: string; amount: number; method: string; status: string };
};

type ListPayload = {
  requests: { id: string; scholarId: string; status: string }[];
};

type ErrorPayload = {
  error: { code: string };
};

function jsonRequest(method: string, body?: unknown, token?: string, url: string = BASE) {
  const request = new NextRequest(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (token) {
    request.cookies.set(ACCESS_TOKEN_COOKIE, token);
  }

  return request;
}

async function accessTokenFor(roles: UserRole[], phoneNumber = "01712345678") {
  const result = await provisionUser({
    email: "member-" + phoneNumber + "@example.com",
    phoneNumber,
    displayName: "Payout Member",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles,
  });

  return result.tokens.accessToken;
}

/** Opens a withdrawal through the route and returns its payload. */
async function openWithdrawal(token: string, amount = 5000) {
  const response = await requestPayoutRoute(
    jsonRequest("POST", { amount, method: "bkash", accountReference: "01712345678" }, token),
  );

  return (await response.json()) as PayoutPayload;
}

describe("payout routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetPayoutStoreForTesting();
  });

  it("rejects unauthenticated reads with 401", async () => {
    const response = await listPayoutsRoute(jsonRequest("GET"));
    const payload = (await response.json()) as ErrorPayload;

    expect(response.status).toBe(401);
    expect(payload.error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("rejects a caller who may neither request nor manage payouts with 403", async () => {
    const token = await accessTokenFor(["learner"]);
    const response = await requestPayoutRoute(
      jsonRequest("POST", { amount: 5000, method: "bkash", accountReference: "01712345678" }, token),
    );
    const payload = (await response.json()) as ErrorPayload;

    expect(response.status).toBe(403);
    expect(payload.error.code).toBe("PAYOUT_FORBIDDEN");
  });

  it("opens a withdrawal request for the caller", async () => {
    const token = await accessTokenFor(["scholar"]);
    const response = await requestPayoutRoute(
      jsonRequest("POST", { amount: 5000, method: "bkash", accountReference: "01712345678" }, token),
    );
    const payload = (await response.json()) as PayoutPayload;

    expect(response.status).toBe(201);
    expect(payload.request).toMatchObject({ amount: 5000, method: "bkash", status: "requested" });
  });

  it("rejects an invalid withdrawal payload with 400", async () => {
    const token = await accessTokenFor(["scholar"]);
    const response = await requestPayoutRoute(
      jsonRequest("POST", { amount: 0, method: "bkash", accountReference: "01712345678" }, token),
    );
    const payload = (await response.json()) as ErrorPayload;

    expect(response.status).toBe(400);
    expect(payload.error.code).toBe("PAYOUT_VALIDATION_FAILED");
  });

  it("shows an administrator the whole queue and a scholar only their own", async () => {
    const scholarToken = await accessTokenFor(["scholar"], "01712345678");
    const otherToken = await accessTokenFor(["scholar"], "01799999999");
    const adminToken = await accessTokenFor(["admin"], "01711111111");

    await openWithdrawal(scholarToken);
    await openWithdrawal(otherToken);

    const queueResponse = await listPayoutsRoute(jsonRequest("GET", undefined, adminToken));
    const queue = (await queueResponse.json()) as ListPayload;

    expect(queueResponse.status).toBe(200);
    expect(queue.requests).toHaveLength(2);

    const ownResponse = await listPayoutsRoute(jsonRequest("GET", undefined, scholarToken));
    const own = (await ownResponse.json()) as ListPayload;

    expect(ownResponse.status).toBe(200);
    expect(own.requests).toHaveLength(1);
  });

  it("caps the queue at the requested page size", async () => {
    const token = await accessTokenFor(["scholar"]);
    await openWithdrawal(token, 1000);
    await openWithdrawal(token, 2000);
    await openWithdrawal(token, 3000);

    const response = await listPayoutsRoute(jsonRequest("GET", undefined, token, `${BASE}?limit=2`));
    const payload = (await response.json()) as ListPayload;

    expect(response.status).toBe(200);
    expect(payload.requests).toHaveLength(2);
  });
});

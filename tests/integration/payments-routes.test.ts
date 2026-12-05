import { NextRequest } from "next/server";

import { PATCH as patchPaymentsRoute, POST as postPaymentsRoute } from "@/app/api/payments/route";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import type { UserRole } from "@/src/modules/identity/domain/auth-types";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import {
  getRevenueStore,
  resetRevenueStoreForTesting,
} from "@/src/modules/payments/infrastructure/payment-store";

const PAYMENTS_URL = "http://localhost/api/payments";

type ErrorPayload = {
  error: { code: string };
};

function jsonRequest(method: "POST" | "PATCH", body?: unknown, token?: string) {
  const request = new NextRequest(PAYMENTS_URL, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (token) {
    request.cookies.set(ACCESS_TOKEN_COOKIE, token);
  }

  return request;
}

async function persona(phoneNumber: string, roles: UserRole[]) {
  const result = await provisionUser({
    email: "member-" + (phoneNumber) + "@example.com",
    phoneNumber,
    displayName: "Payments Administrator",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles,
  });

  return { token: result.tokens.accessToken, userId: result.user.id };
}

describe("payments routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetRevenueStoreForTesting();
  });

  it("rejects an unauthenticated submission with 401", async () => {
    const response = await postPaymentsRoute(
      jsonRequest("POST", { label: "March", source: "subscription", amount: 5000 }),
    );

    expect(response.status).toBe(401);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("refuses a non-administrator with 403 and stores nothing", async () => {
    const member = await persona("01712345678", ["learner"]);

    const response = await postPaymentsRoute(
      jsonRequest("POST", { label: "March", source: "subscription", amount: 5000 }, member.token),
    );

    expect(response.status).toBe(403);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("PAYMENT_FORBIDDEN");
    expect(getRevenueStore().entries).toHaveLength(0);
  });

  it("records an administrator's entry as pending with 201", async () => {
    const admin = await persona("01712345678", ["admin"]);

    const response = await postPaymentsRoute(
      jsonRequest(
        "POST",
        { label: "March subscriptions", source: "subscription", amount: 5000 },
        admin.token,
      ),
    );
    const payload = (await response.json()) as {
      entry: { id: string; recordedBy: string; status: string; label: string; source: string; amount: number };
    };

    expect(response.status).toBe(201);
    expect(payload.entry.recordedBy).toBe(admin.userId);
    expect(payload.entry.status).toBe("pending");
    expect(payload.entry.label).toBe("March subscriptions");
    expect(payload.entry.source).toBe("subscription");
    expect(payload.entry.amount).toBe(5000);
    expect(payload.entry.id).toHaveLength(36);

    expect(getRevenueStore().entries).toHaveLength(1);
  });

  it("rejects an empty label with 400 and stores nothing", async () => {
    const admin = await persona("01712345678", ["admin"]);

    const response = await postPaymentsRoute(
      jsonRequest("POST", { label: "", source: "subscription", amount: 5000 }, admin.token),
    );

    expect(response.status).toBe(400);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("PAYMENT_VALIDATION_FAILED");
    expect(getRevenueStore().entries).toHaveLength(0);
  });

  it("rejects a non-positive amount with 400", async () => {
    const admin = await persona("01712345678", ["admin"]);

    const response = await postPaymentsRoute(
      jsonRequest("POST", { label: "March", source: "subscription", amount: 0 }, admin.token),
    );

    expect(response.status).toBe(400);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("PAYMENT_VALIDATION_FAILED");
  });

  it("rejects an unsupported revenue stream with 400", async () => {
    const admin = await persona("01712345678", ["admin"]);

    const response = await postPaymentsRoute(
      jsonRequest("POST", { label: "March", source: "donations", amount: 5000 }, admin.token),
    );

    expect(response.status).toBe(400);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("PAYMENT_VALIDATION_FAILED");
  });

  it("settles an entry through the status endpoint", async () => {
    const admin = await persona("01712345678", ["admin"]);

    const created = (await (
      await postPaymentsRoute(jsonRequest("POST", { label: "March subscriptions", source: "subscription", amount: 5000 }, admin.token))
    ).json()) as { entry: { id: string } };

    const response = await patchPaymentsRoute(
      jsonRequest("PATCH", { id: created.entry.id, status: "settled" }, admin.token),
    );
    const payload = (await response.json()) as { entry: { status: string } };

    expect(response.status).toBe(200);
    expect(payload.entry.status).toBe("settled");
    expect(getRevenueStore().entries[0]?.status).toBe("settled");
  });

  it("returns 404 when the entry to advance does not exist", async () => {
    const admin = await persona("01712345678", ["admin"]);

    const response = await patchPaymentsRoute(jsonRequest("PATCH", { id: "missing", status: "settled" }, admin.token));

    expect(response.status).toBe(404);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("PAYMENT_NOT_FOUND");
  });

  it("refuses a non-administrator's status change with 403", async () => {
    const member = await persona("01712345678", ["learner"]);

    const response = await patchPaymentsRoute(jsonRequest("PATCH", { id: "e-1", status: "settled" }, member.token));

    expect(response.status).toBe(403);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("PAYMENT_FORBIDDEN");
  });
});

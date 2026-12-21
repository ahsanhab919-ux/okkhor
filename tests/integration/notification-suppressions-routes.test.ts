import { createHmac } from "node:crypto";

import { NextRequest } from "next/server";
import { vi } from "vitest";

import { POST as moderateThreadRoute } from "@/app/api/community/moderation/threads/[id]/route";
import { POST as createThreadRoute } from "@/app/api/community/threads/route";
import { DELETE as clearSuppressionRoute } from "@/app/api/admin/notifications/suppressions/[id]/route";
import { GET as listSuppressionsRoute } from "@/app/api/admin/notifications/suppressions/route";
import { POST as deliveryWebhookRoute } from "@/app/api/notifications/webhooks/delivery/route";
import { resetCommunityStoreForTesting } from "@/src/modules/community/infrastructure/community-store";
import { provisionUser, refreshUserSession } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import type { UserRole } from "@/src/modules/identity/domain/auth-types";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import {
  getStaffScopeRepository,
  resetStaffScopeRepositoryForTesting,
} from "@/src/modules/identity/infrastructure/staff-scope-repository";
import type { NotificationSuppression } from "@/src/modules/notifications/domain/notification-suppression";
import { resetNotificationSuppressionStoreForTesting } from "@/src/modules/notifications/infrastructure/notification-suppression-store";
import {
  getMemoryNotificationRepository,
  resetNotificationStoreForTesting,
} from "@/src/modules/notifications/infrastructure/notification-store";
import { DELIVERY_WEBHOOK_SIGNATURE_HEADER } from "@/src/modules/notifications/infrastructure/notification-webhook-signature";
import { resetBulkheads } from "@/src/modules/platform/resilience/application/bulkhead";
import { resetBreakers } from "@/src/modules/platform/resilience/application/breaker";
import { resetSmsNotificationChannelForTesting } from "@/src/modules/platform/infrastructure/sms-notification-channel";
import { resetSettingsStoreForTesting } from "@/src/modules/settings/infrastructure/settings-store";

const DELIVERY_URL = "http://localhost/api/notifications/webhooks/delivery";
const SUPPRESSIONS_URL = "http://localhost/api/admin/notifications/suppressions";
const THREADS_URL = "http://localhost/api/community/threads";
const SECRET = "whsec_delivery_test";

type ErrorPayload = {
  error: { code: string };
};

function sign(rawBody: string): string {
  return createHmac("sha256", SECRET).update(rawBody, "utf8").digest("hex");
}

function webhookRequest(body: unknown, signature: string | undefined = undefined) {
  const rawBody = JSON.stringify(body);

  return new NextRequest(DELIVERY_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      [DELIVERY_WEBHOOK_SIGNATURE_HEADER]: signature ?? sign(rawBody),
    },
    body: rawBody,
  });
}

function adminRequest(method: "GET" | "DELETE", token?: string, url: string = SUPPRESSIONS_URL) {
  const request = new NextRequest(url, { method });

  if (token) {
    request.cookies.set(ACCESS_TOKEN_COOKIE, token);
  }

  return request;
}

function idContext(id: string) {
  return { params: Promise.resolve({ id }) };
}

function jsonRequest(method: string, body: unknown, token: string, url: string) {
  const request = new NextRequest(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  request.cookies.set(ACCESS_TOKEN_COOKIE, token);

  return request;
}

async function persona(phoneNumber: string, roles: UserRole[] = ["learner"]) {
  const result = await provisionUser({
    email: "member-" + phoneNumber + "@example.com",
    phoneNumber,
    displayName: "Suppression Member",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles,
  });

  return { token: result.tokens.accessToken, userId: result.user.id };
}

async function adminPersona(phoneNumber: string, scopes: string[] = ["communications"]) {
  const grant = await provisionUser({
    email: "staff-" + phoneNumber + "@example.com",
    phoneNumber,
    displayName: "Suppression Admin",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: [],
    accountKind: "staff",
    staffTier: "admin",
  });

  for (const scope of scopes) {
    await getStaffScopeRepository().grantScope({
      userId: grant.user.id,
      scope: scope as never,
      grantedBy: grant.user.id,
    });
  }

  const refreshed = await refreshUserSession(grant.tokens.refreshToken, {
    deviceHash: hashDeviceId(grant.deviceToken!),
  });

  return { token: refreshed.tokens.accessToken, userId: grant.user.id };
}

async function createThreadFor(token: string, title = "A thread") {
  const response = await createThreadRoute(jsonRequest("POST", { title, body: "Body" }, token, THREADS_URL));

  return ((await response.json()) as { thread: { id: string } }).thread.id;
}

async function adminList(token: string) {
  const response = await listSuppressionsRoute(adminRequest("GET", token));

  return {
    status: response.status,
    suppressions: ((await response.json()) as { suppressions: NotificationSuppression[] }).suppressions,
  };
}

describe("notification suppression routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetStaffScopeRepositoryForTesting();
    resetCommunityStoreForTesting();
    resetNotificationStoreForTesting();
    resetNotificationSuppressionStoreForTesting();
    resetSettingsStoreForTesting();
    resetSmsNotificationChannelForTesting();
    resetBreakers();
    resetBulkheads();
    vi.stubEnv("NOTIFICATION_DELIVERY_WEBHOOK_SECRET", SECRET);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("rejects an unauthenticated admin request with 401", async () => {
    const list = await listSuppressionsRoute(adminRequest("GET"));

    expect(list.status).toBe(401);
    expect(((await list.json()) as ErrorPayload).error.code).toBe("AUTH_UNAUTHORIZED");

    const clear = await clearSuppressionRoute(adminRequest("DELETE"), idContext("s1"));

    expect(clear.status).toBe(401);
    expect(((await clear.json()) as ErrorPayload).error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("refuses a staff member without the communications scope with 403", async () => {
    const staff = await adminPersona("01710000001", ["moderation"]);

    const response = await listSuppressionsRoute(adminRequest("GET", staff.token));

    expect(response.status).toBe(403);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("AUTH_FORBIDDEN");
  });

  it("rejects an unsigned delivery webhook and records nothing", async () => {
    const response = await deliveryWebhookRoute(
      new NextRequest(DELIVERY_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel: "email", address: "member@example.com", reason: "bounce" }),
      }),
    );

    expect(response.status).toBe(401);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("NOTIFICATION_SIGNATURE_INVALID");

    const admin = await adminPersona("01710000002");

    expect((await adminList(admin.token)).suppressions).toEqual([]);
  });

  it("records a signed bounce, lists it for an administrator, then clears it", async () => {
    const response = await deliveryWebhookRoute(
      webhookRequest({ channel: "email", address: "Ops@Example.com ", reason: "bounce" }),
    );
    const body = (await response.json()) as { suppression: NotificationSuppression };

    expect(response.status).toBe(200);
    expect(body.suppression).toMatchObject({
      channel: "email",
      address: "ops@example.com",
      reason: "bounce",
      source: "webhook",
    });

    const admin = await adminPersona("01710000001");
    const listed = await adminList(admin.token);

    expect(listed.status).toBe(200);
    expect(listed.suppressions).toHaveLength(1);
    expect(listed.suppressions[0].id).toBe(body.suppression.id);

    const cleared = await clearSuppressionRoute(
      adminRequest("DELETE", admin.token, `${SUPPRESSIONS_URL}/${body.suppression.id}`),
      idContext(body.suppression.id),
    );

    expect(cleared.status).toBe(200);
    expect(((await cleared.json()) as { removed: boolean }).removed).toBe(true);
    expect((await adminList(admin.token)).suppressions).toEqual([]);
  });

  it("is idempotent for a repeated signed bounce", async () => {
    await deliveryWebhookRoute(webhookRequest({ channel: "sms", address: "8801712345678", reason: "bounce" }));
    await deliveryWebhookRoute(
      webhookRequest({ channel: "sms", address: "+880 171-234 5678", reason: "complaint" }),
    );

    const admin = await adminPersona("01710000001");
    const listed = await adminList(admin.token);

    expect(listed.suppressions).toHaveLength(1);
    expect(listed.suppressions[0].reason).toBe("complaint");
  });

  it("rejects a webhook reason outside bounce/complaint", async () => {
    const response = await deliveryWebhookRoute(
      webhookRequest({ channel: "email", address: "member@example.com", reason: "manual" }),
    );

    expect(response.status).toBe(400);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("NOTIFICATION_VALIDATION_FAILED");
  });

  it("returns 404 when clearing an unknown suppression id", async () => {
    const admin = await adminPersona("01710000001");

    const response = await clearSuppressionRoute(
      adminRequest("DELETE", admin.token, `${SUPPRESSIONS_URL}/missing`),
      idContext("missing"),
    );

    expect(response.status).toBe(404);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("NOTIFICATION_SUPPRESSION_NOT_FOUND");
  });

  it("skips the outbound send for a suppressed phone number but still records the inbox row", async () => {
    vi.stubEnv("NOTIFICATION_CHANNEL_DRIVER", "sms");
    vi.stubEnv("NOTIFICATION_SMS_WEBHOOK_URL", "https://sms.example/send");

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 200 }));

    const admin = await adminPersona("01710000001", ["moderation"]);
    const member = await persona("01712345678");
    const threadId = await createThreadFor(member.token, "Suppressed thread");

    await deliveryWebhookRoute(webhookRequest({ channel: "sms", address: "8801712345678", reason: "bounce" }));

    const hidden = await moderateThreadRoute(
      jsonRequest("POST", { action: "hide" }, admin.token, THREADS_URL),
      idContext(threadId),
    );

    expect(hidden.status).toBe(200);
    // The suppressed destination is skipped before the gateway is ever called...
    expect(fetchSpy).not.toHaveBeenCalled();
    // ...but the notification row was still persisted, so the inbox keeps the outcome.
    expect(await getMemoryNotificationRepository().listNotifications(member.userId, { limit: 10 })).toHaveLength(1);
  });

  it("delivers to an unsuppressed phone number", async () => {
    vi.stubEnv("NOTIFICATION_CHANNEL_DRIVER", "sms");
    vi.stubEnv("NOTIFICATION_SMS_WEBHOOK_URL", "https://sms.example/send");

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 200 }));

    const admin = await adminPersona("01710000001", ["moderation"]);
    const member = await persona("01712345678");
    const threadId = await createThreadFor(member.token, "Delivered thread");

    const hidden = await moderateThreadRoute(
      jsonRequest("POST", { action: "hide" }, admin.token, THREADS_URL),
      idContext(threadId),
    );

    expect(hidden.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});

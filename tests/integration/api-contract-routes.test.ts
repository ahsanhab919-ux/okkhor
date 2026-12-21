// Runtime response-shape contract tests.
//
// `npm run spec:check` proves every `app/api` route is *documented* in the assembled OpenAPI
// document, but it never runs a handler. This suite closes that gap: it drives real handlers and
// validates each JSON body against the schema the committed spec declares for its `(method, path,
// status)` via `tests/support/openapi-contract.ts`. A renamed field, a dropped key, or a scalar that
// became a string is now a failing test rather than a silent drift.
//
// Only endpoints reachable without a live database are covered (health, and the notification surface
// in its memory-store mode); widening the set is a matter of adding a case here.
import { NextRequest } from "next/server";
import { vi } from "vitest";

import { GET as listSuppressionsRoute } from "@/app/api/admin/notifications/suppressions/route";
import { GET as healthRoute } from "@/app/api/health/route";
import { GET as healthReadyRoute } from "@/app/api/health/ready/route";
import { GET as listNotificationsRoute } from "@/app/api/notifications/route";
import { resetSchedulerStatusForTesting } from "@/app/scheduler/scheduler-status";
import { provisionUser, refreshUserSession } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import {
  getStaffScopeRepository,
  resetStaffScopeRepositoryForTesting,
} from "@/src/modules/identity/infrastructure/staff-scope-repository";
import { resetObjectStoreForTesting } from "@/src/modules/media/infrastructure/object-store";
import {
  getMemoryNotificationRepository,
  resetNotificationStoreForTesting,
} from "@/src/modules/notifications/infrastructure/notification-store";
import { resetNotificationSuppressionStoreForTesting } from "@/src/modules/notifications/infrastructure/notification-suppression-store";
import { resetLogNotificationChannelForTesting } from "@/src/modules/platform/infrastructure/log-notification-channel";

import {
  loadOpenApiDocument,
  validateResponse,
  type ContractTarget,
  type HttpMethod,
  type OpenApiDocument,
} from "../support/openapi-contract";

const spec: OpenApiDocument = loadOpenApiDocument();

const NOTIFICATIONS_URL = "http://localhost/api/notifications";
const SUPPRESSIONS_URL = "http://localhost/api/admin/notifications/suppressions";

function request(method: HttpMethod, url: string, token?: string): NextRequest {
  const next = new NextRequest(url, { method });

  if (token) {
    next.cookies.set(ACCESS_TOKEN_COOKIE, token);
  }

  return next;
}

async function member(phoneNumber: string) {
  const result = await provisionUser({
    email: "member-" + phoneNumber + "@example.com",
    phoneNumber,
    displayName: "Contract Member",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: ["learner"],
  });

  return { token: result.tokens.accessToken, userId: result.user.id };
}

async function staff(phoneNumber: string, scopes: string[]) {
  const grant = await provisionUser({
    email: "staff-" + phoneNumber + "@example.com",
    phoneNumber,
    displayName: "Contract Staff",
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

/**
 * Assert the response carries the expected status **and** a body that satisfies the schema the
 * committed spec declares for that `(method, path, status)`. The status is asserted first, so a
 * mismatched status fails before the body is checked against the wrong schema.
 */
async function expectConforms(
  response: Response,
  method: HttpMethod,
  path: string,
  status: number,
): Promise<void> {
  expect(response.status).toBe(status);

  const target: ContractTarget = { method, path, status };
  const body = await response.json();

  expect(validateResponse(spec, target, body)).toEqual([]);
}

describe("API response-shape contracts", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetStaffScopeRepositoryForTesting();
    resetNotificationStoreForTesting();
    resetNotificationSuppressionStoreForTesting();
    resetLogNotificationChannelForTesting();
    resetSchedulerStatusForTesting();
    resetObjectStoreForTesting();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("GET /api/health returns the documented RuntimeStatus", async () => {
    await expectConforms(await healthRoute(), "get", "/api/health", 200);
  });

  it("GET /api/health/ready returns the documented ReadinessStatus in memory mode", async () => {
    vi.stubEnv("DATABASE_URL", "");

    await expectConforms(await healthReadyRoute(), "get", "/api/health/ready", 200);
  });

  it("GET /api/health/ready returns the documented ReadinessStatus when unconfigured in production", async () => {
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("NODE_ENV", "production");

    await expectConforms(await healthReadyRoute(), "get", "/api/health/ready", 503);
  });

  it("GET /api/notifications rejects an unauthenticated caller with the documented envelope", async () => {
    await expectConforms(
      await listNotificationsRoute(request("get", NOTIFICATIONS_URL)),
      "get",
      "/api/notifications",
      401,
    );
  });

  it("GET /api/notifications returns the documented NotificationsResponse for a member", async () => {
    const { token, userId } = await member("01712345678");

    await getMemoryNotificationRepository().createNotification({
      id: "contract-1",
      recipientId: userId,
      type: "content_hidden",
      category: "community",
      title: "Your thread was hidden",
      body: "A moderator hid your thread.",
      href: "/community",
      dedupeKey: "content_hidden:contract-1",
      createdAt: new Date().toISOString(),
    });

    await expectConforms(
      await listNotificationsRoute(request("get", NOTIFICATIONS_URL, token)),
      "get",
      "/api/notifications",
      200,
    );
  });

  it("GET /api/admin/notifications/suppressions rejects an unauthenticated caller with the documented envelope", async () => {
    await expectConforms(
      await listSuppressionsRoute(request("get", SUPPRESSIONS_URL)),
      "get",
      "/api/admin/notifications/suppressions",
      401,
    );
  });

  it("GET /api/admin/notifications/suppressions refuses a staff member without the communications scope", async () => {
    const nonCommunications = await staff("01710000001", ["moderation"]);

    await expectConforms(
      await listSuppressionsRoute(request("get", SUPPRESSIONS_URL, nonCommunications.token)),
      "get",
      "/api/admin/notifications/suppressions",
      403,
    );
  });

  it("GET /api/admin/notifications/suppressions returns the documented response for a communications holder", async () => {
    const holder = await staff("01710000002", ["communications"]);

    await expectConforms(
      await listSuppressionsRoute(request("get", SUPPRESSIONS_URL, holder.token)),
      "get",
      "/api/admin/notifications/suppressions",
      200,
    );
  });
});

import { NextRequest } from "next/server";
import { vi } from "vitest";

import { listPublishedItems } from "@/src/modules/content/application/content-service";
import { resetContentStoreForTesting } from "@/src/modules/content/infrastructure/content-store";
import {
  provisionUser,
  refreshUserSession,
} from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import type { UserRole } from "@/src/modules/identity/domain/auth-types";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import {
  getStaffScopeRepository,
  resetStaffScopeRepositoryForTesting,
} from "@/src/modules/identity/infrastructure/staff-scope-repository";
import { listNotifications } from "@/src/modules/notifications/application/notification-service";
import { resetNotificationStoreForTesting } from "@/src/modules/notifications/infrastructure/notification-store";
import {
  getMemorySettingsRepository,
  resetSettingsStoreForTesting,
} from "@/src/modules/settings/infrastructure/settings-store";

import { PATCH as updateItemRoute } from "@/app/api/content/items/[id]/route";
import { POST as createItemRoute } from "@/app/api/content/items/route";
import { GET as getReviewRoute, PATCH as reviewItemRoute } from "@/app/api/content/reviews/[id]/route";
import { GET as reviewQueueRoute } from "@/app/api/content/reviews/route";

const BASE = "http://localhost/api/content/items";
const REVIEWS = "http://localhost/api/content/reviews";

type ItemPayload = {
  item: { id: string; status: string; updatedAt: string; authorId?: string };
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

function itemContext(id: string) {
  return { params: Promise.resolve({ id }) };
}

/**
 * The admin sites in this suite need a *staff* principal, not a member holding the `admin` role —
 * under D5 a staff account cannot author, and its review power comes from the `content-review`
 * scope. A staff account is provisioned with no member role, granted the scope through the memory
 * staff-scope repository (Task 7), then re-minted: `provisionUser` mints the token before any grant
 * exists, so `refreshUserSession` is how the claim picks the scope up.
 */
async function register(roles: UserRole[], phoneNumber: string, staff = false) {
  if (staff) {
    const grant = await provisionUser({
      email: "staff-" + phoneNumber + "@example.com",
      phoneNumber,
      displayName: "Studio Reviewer",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: [],
      accountKind: "staff",
      staffTier: "admin",
    });

    await getStaffScopeRepository().grantScope({
      userId: grant.user.id,
      scope: "content-review",
      grantedBy: grant.user.id,
    });

    return refreshUserSession(grant.tokens.refreshToken, {
      deviceHash: hashDeviceId(grant.deviceToken!),
    });
  }

  return provisionUser({
    email: "member-" + (phoneNumber) + "@example.com",
    phoneNumber,
    displayName: "Studio Author",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles,
  });
}

async function accessTokenFor(roles: UserRole[], phoneNumber = "01712345678", staff = false) {
  return (await register(roles, phoneNumber, staff)).tokens.accessToken;
}

describe("content authoring routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetContentStoreForTesting();
    resetNotificationStoreForTesting();
    resetStaffScopeRepositoryForTesting();
  });

  it("rejects unauthenticated writes with 401", async () => {
    const response = await createItemRoute(jsonRequest("POST", { title: "T", abstract: "A", summaryBn: "S" }));
    const payload = (await response.json()) as ErrorPayload;

    expect(response.status).toBe(401);
    expect(payload.error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("rejects authenticated learners with 403", async () => {
    const token = await accessTokenFor(["learner"]);
    const response = await createItemRoute(
      jsonRequest("POST", { title: "T", abstract: "A", summaryBn: "S" }, token),
    );
    const payload = (await response.json()) as ErrorPayload;

    expect(response.status).toBe(403);
    expect(payload.error.code).toBe("CONTENT_FORBIDDEN");
  });

  it("creates a draft as a scholar", async () => {
    const token = await accessTokenFor(["scholar"]);
    const response = await createItemRoute(
      jsonRequest("POST", { title: "T", abstract: "A", summaryBn: "S" }, token),
    );
    const payload = (await response.json()) as ItemPayload;

    expect(response.status).toBe(201);
    expect(payload.item).toMatchObject({ title: "T", status: "draft" });
    expect(payload.item.authorId).toBeTruthy();
  });

  it("rejects an invalid payload with 400", async () => {
    const token = await accessTokenFor(["scholar"]);
    const response = await createItemRoute(
      jsonRequest("POST", { title: "", abstract: "A", summaryBn: "S" }, token),
    );
    const payload = (await response.json()) as ErrorPayload;

    expect(response.status).toBe(400);
    expect(payload.error.code).toBe("CONTENT_VALIDATION_FAILED");
  });

  it("submits an item, publishes it through review, and makes it visible on the public list", async () => {
    const scholarToken = await accessTokenFor(["scholar"]);
    const createResponse = await createItemRoute(
      jsonRequest(
        "POST",
        { title: "T", abstract: "A", summaryBn: "S", sourceUrl: "https://doi.org/10.1000/launch", status: "submitted" },
        scholarToken,
      ),
    );
    const created = (await createResponse.json()) as ItemPayload;

    expect(created.item.status).toBe("submitted");

    const adminToken = await accessTokenFor([], "01712345679", true);
    const publishResponse = await reviewItemRoute(
      jsonRequest(
        "PATCH",
        { status: "published", updatedAt: created.item.updatedAt },
        adminToken,
        `${REVIEWS}/${created.item.id}`,
      ),
      itemContext(created.item.id),
    );
    const published = (await publishResponse.json()) as ItemPayload;

    expect(publishResponse.status).toBe(200);
    expect(published.item.status).toBe("published");

    const page = await listPublishedItems({ limit: 10 });

    expect(page.items.map((item) => item.id)).toContain(created.item.id);
  });

  it("returns 404 when editing an unknown item", async () => {
    const token = await accessTokenFor(["scholar"]);
    const response = await updateItemRoute(
      jsonRequest("PATCH", { title: "T" }, token, `${BASE}/missing`),
      itemContext("missing"),
    );
    const payload = (await response.json()) as ErrorPayload;

    expect(response.status).toBe(404);
    expect(payload.error.code).toBe("CONTENT_ITEM_NOT_FOUND");
  });

  it("rejects a stale edit with 409", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });

    try {
      vi.setSystemTime(new Date("2026-05-01T00:00:00.000Z"));
      const token = await accessTokenFor(["scholar"]);
      const createResponse = await createItemRoute(
        jsonRequest("POST", { title: "T", abstract: "A", summaryBn: "S" }, token),
      );
      const created = (await createResponse.json()) as ItemPayload;

      vi.setSystemTime(new Date("2026-05-01T00:00:10.000Z"));
      await updateItemRoute(
        jsonRequest("PATCH", { title: "First edit", updatedAt: created.item.updatedAt }, token, `${BASE}/${created.item.id}`),
        itemContext(created.item.id),
      );

      vi.setSystemTime(new Date("2026-05-01T00:00:20.000Z"));
      const staleResponse = await updateItemRoute(
        jsonRequest("PATCH", { title: "Stale edit", updatedAt: created.item.updatedAt }, token, `${BASE}/${created.item.id}`),
        itemContext(created.item.id),
      );
      const payload = (await staleResponse.json()) as ErrorPayload;

      expect(staleResponse.status).toBe(409);
      expect(payload.error.code).toBe("CONTENT_CONFLICT");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("content review routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetContentStoreForTesting();
    resetNotificationStoreForTesting();
    resetSettingsStoreForTesting();
    resetStaffScopeRepositoryForTesting();
  });

  async function submitItem(title: string) {
    const author = await register(["scholar"], "01712345678");
    const response = await createItemRoute(
      jsonRequest(
        "POST",
        { title, abstract: "A", summaryBn: "S", sourceUrl: "https://doi.org/10.1000/launch", status: "submitted" },
        author.tokens.accessToken,
      ),
    );
    const payload = (await response.json()) as ItemPayload;

    return { authorId: author.user.id, itemId: payload.item.id, updatedAt: payload.item.updatedAt };
  }

  it("rejects unauthenticated review reads with 401", async () => {
    const response = await reviewQueueRoute(jsonRequest("GET", undefined));
    const payload = (await response.json()) as ErrorPayload;

    expect(response.status).toBe(401);
    expect(payload.error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("rejects a scholar from listing the review queue with 403", async () => {
    const token = await accessTokenFor(["scholar"]);
    const response = await reviewQueueRoute(jsonRequest("GET", undefined, token));
    const payload = (await response.json()) as ErrorPayload;

    expect(response.status).toBe(403);
    expect(payload.error.code).toBe("CONTENT_FORBIDDEN");
  });

  it("lists submitted items for an administrator and returns one by id", async () => {
    const { itemId } = await submitItem("Awaiting review");
    const adminToken = await accessTokenFor([], "01712345679", true);

    const queueResponse = await reviewQueueRoute(jsonRequest("GET", undefined, adminToken));
    const queue = (await queueResponse.json()) as { items: { id: string }[] };

    expect(queueResponse.status).toBe(200);
    expect(queue.items.map((item) => item.id)).toContain(itemId);

    const detailResponse = await getReviewRoute(
      jsonRequest("GET", undefined, adminToken, `${REVIEWS}/${itemId}`),
      itemContext(itemId),
    );

    expect(detailResponse.status).toBe(200);
  });

  it("returns 404 for an unknown item", async () => {
    const adminToken = await accessTokenFor([], "01712345679", true);
    const response = await getReviewRoute(
      jsonRequest("GET", undefined, adminToken, `${REVIEWS}/missing`),
      itemContext("missing"),
    );
    const payload = (await response.json()) as ErrorPayload;

    expect(response.status).toBe(404);
    expect(payload.error.code).toBe("CONTENT_ITEM_NOT_FOUND");
  });

  it("publishes a submission and notifies its author", async () => {
    const { authorId, itemId, updatedAt } = await submitItem("To publish");
    const adminToken = await accessTokenFor([], "01712345679", true);

    const response = await reviewItemRoute(
      jsonRequest("PATCH", { status: "published", updatedAt }, adminToken, `${REVIEWS}/${itemId}`),
      itemContext(itemId),
    );
    const payload = (await response.json()) as ItemPayload;

    expect(response.status).toBe(200);
    expect(payload.item.status).toBe("published");

    const inbox = await listNotifications({ id: authorId });

    expect(inbox).toHaveLength(1);
    expect(inbox[0].type).toBe("content_approved");
  });

  it("requests changes and notifies the author with the outcome", async () => {
    const { authorId, itemId, updatedAt } = await submitItem("Needs work");
    const adminToken = await accessTokenFor([], "01712345679", true);

    const response = await reviewItemRoute(
      jsonRequest(
        "PATCH",
        { status: "changes_requested", reviewNote: "Add sources.", updatedAt },
        adminToken,
        `${REVIEWS}/${itemId}`,
      ),
      itemContext(itemId),
    );
    const payload = (await response.json()) as ItemPayload;

    expect(response.status).toBe(200);
    expect(payload.item.status).toBe("changes_requested");

    const inbox = await listNotifications({ id: authorId });

    expect(inbox).toHaveLength(1);
    expect(inbox[0].type).toBe("content_changes_requested");
  });

  it("does not notify the author when they turned system push off", async () => {
    const { authorId, itemId, updatedAt } = await submitItem("Muted author");
    const adminToken = await accessTokenFor([], "01712345679", true);

    await getMemorySettingsRepository().upsertPreferences({
      userId: authorId,
      theme: "dark",
      fontScale: 16,
      emailDispatch: true,
      systemPush: false,
      weeklyRoundups: false,
      screenReaderOptimized: false,
      notifySecurity: true,
      notifyMembership: true,
      notifyContent: true,
      notifyCommunity: true,
      notifySessions: true,
      brandSound: true,
      updatedAt: "2026-11-29T00:00:00.000Z",
    });

    const response = await reviewItemRoute(
      jsonRequest("PATCH", { status: "published", updatedAt }, adminToken, `${REVIEWS}/${itemId}`),
      itemContext(itemId),
    );

    expect(response.status).toBe(200);
    expect(((await response.json()) as ItemPayload).item.status).toBe("published");
    expect(await listNotifications({ id: authorId })).toHaveLength(0);
  });

  it("rejects a decision on an item that is no longer in review with 409", async () => {
    const { itemId, updatedAt } = await submitItem("Already decided");
    const adminToken = await accessTokenFor([], "01712345679", true);

    await reviewItemRoute(
      jsonRequest("PATCH", { status: "published", updatedAt }, adminToken, `${REVIEWS}/${itemId}`),
      itemContext(itemId),
    );

    const secondResponse = await reviewItemRoute(
      jsonRequest("PATCH", { status: "changes_requested", updatedAt }, adminToken, `${REVIEWS}/${itemId}`),
      itemContext(itemId),
    );
    const payload = (await secondResponse.json()) as ErrorPayload;

    expect(secondResponse.status).toBe(409);
    expect(payload.error.code).toBe("CONTENT_CONFLICT");
  });
});

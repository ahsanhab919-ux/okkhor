import { NextRequest } from "next/server";
import { vi } from "vitest";

import {
  getContentAuditStore,
  resetContentAuditStoreForTesting,
} from "@/src/modules/audit/infrastructure/audit-store";
import { listPublishedItems } from "@/src/modules/content/application/content-service";
import {
  getMemoryContentRepository,
  resetContentStoreForTesting,
} from "@/src/modules/content/infrastructure/content-store";
import {
  provisionUser,
  refreshUserSession,
} from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import type { UserRole } from "@/src/modules/identity/domain/auth-types";
import type { StaffScope } from "@/src/modules/identity/domain/staff-scopes";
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

import { PATCH as correctNotesRoute } from "@/app/api/content/items/[id]/notes/route";
import { PATCH as updateItemRoute } from "@/app/api/content/items/[id]/route";
import { POST as restoreItemRoute } from "@/app/api/content/items/[id]/restore/route";
import { POST as takedownItemRoute } from "@/app/api/content/items/[id]/takedown/route";
import { POST as trashItemRoute } from "@/app/api/content/items/[id]/trash/route";
import { POST as unpublishItemRoute } from "@/app/api/content/items/[id]/unpublish/route";
import { POST as createItemRoute } from "@/app/api/content/items/route";
import { GET as getReviewRoute, PATCH as reviewItemRoute } from "@/app/api/content/reviews/[id]/route";
import { GET as reviewQueueRoute } from "@/app/api/content/reviews/route";

const BASE = "http://localhost/api/content/items";
const REVIEWS = "http://localhost/api/content/reviews";

type ItemPayload = {
  item: {
    id: string;
    status: string;
    updatedAt: string;
    authorId?: string;
    publishedAt?: string;
    removalReason?: string;
    notesEn?: string;
  };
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

/**
 * A staff principal holding one named scope — the takedown path needs `moderation`, which
 * `content-review` deliberately does not imply (spec §5.4 row 3, §6.1). Same grant-then-remint shape
 * as `register`'s staff branch, but the scope is chosen by the caller.
 */
async function provisionScopedStaff(scope: StaffScope, phoneNumber: string) {
  const grant = await provisionUser({
    email: "staff-" + phoneNumber + "@example.com",
    phoneNumber,
    displayName: "Studio Administrator",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: [],
    accountKind: "staff",
    staffTier: "admin",
  });

  await getStaffScopeRepository().grantScope({
    userId: grant.user.id,
    scope,
    grantedBy: grant.user.id,
  });

  return refreshUserSession(grant.tokens.refreshToken, {
    deviceHash: hashDeviceId(grant.deviceToken!),
  });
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

/**
 * The moderation verbs the authoring and review suites above do not reach: the creator trash and its
 * restore, the administrator takedown, and the administrator unpublish. Each asserts the three spec
 * §3.2 properties — the permission gate (401/403/404), the input validation (400), and the audit row
 * written on mutation.
 */
describe("content moderation routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetContentStoreForTesting();
    resetContentAuditStoreForTesting();
    resetStaffScopeRepositoryForTesting();
  });

  async function createOwnedDraft(token: string) {
    const response = await createItemRoute(
      jsonRequest("POST", { title: "T", abstract: "A", summaryBn: "S" }, token),
    );

    return (await response.json()) as ItemPayload;
  }

  it("rejects an unauthenticated trash with 401", async () => {
    const response = await trashItemRoute(
      jsonRequest("POST", undefined, undefined, `${BASE}/x/trash`),
      itemContext("x"),
    );
    const payload = (await response.json()) as ErrorPayload;

    expect(response.status).toBe(401);
    expect(payload.error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("trashes the author's own item and journals the removal", async () => {
    const token = await accessTokenFor(["scholar"]);
    const created = await createOwnedDraft(token);

    const response = await trashItemRoute(
      jsonRequest("POST", undefined, token, `${BASE}/${created.item.id}/trash`),
      itemContext(created.item.id),
    );
    const payload = (await response.json()) as ItemPayload;

    expect(response.status).toBe(200);
    expect(payload.item.status).toBe("removed");
    expect(getContentAuditStore().events.map((event) => event.action)).toContain(
      "content_item.removed",
    );
  });

  it("refuses a staff reviewer the creator trash with 403", async () => {
    const authorToken = await accessTokenFor(["scholar"]);
    const created = await createOwnedDraft(authorToken);
    const staffToken = await accessTokenFor([], "01712345690", true);

    const response = await trashItemRoute(
      jsonRequest("POST", undefined, staffToken, `${BASE}/${created.item.id}/trash`),
      itemContext(created.item.id),
    );
    const payload = (await response.json()) as ErrorPayload;

    expect(response.status).toBe(403);
    expect(payload.error.code).toBe("CONTENT_FORBIDDEN");
  });

  it("restores the author's own trash back to draft and journals the retraction", async () => {
    const token = await accessTokenFor(["scholar"]);
    const created = await createOwnedDraft(token);
    await trashItemRoute(
      jsonRequest("POST", undefined, token, `${BASE}/${created.item.id}/trash`),
      itemContext(created.item.id),
    );

    const response = await restoreItemRoute(
      jsonRequest("POST", undefined, token, `${BASE}/${created.item.id}/restore`),
      itemContext(created.item.id),
    );
    const payload = (await response.json()) as ItemPayload;

    expect(response.status).toBe(200);
    expect(payload.item.status).toBe("draft");
    expect(payload.item.publishedAt).toBeUndefined();
    expect(getContentAuditStore().events.map((event) => event.action)).toContain(
      "content_item.unpublished",
    );
  });

  it("takes any item down for a moderator and journals the stated reason", async () => {
    const authorToken = await accessTokenFor(["scholar"]);
    const created = await createOwnedDraft(authorToken);
    const moderator = await provisionScopedStaff("moderation", "01712345691");

    const response = await takedownItemRoute(
      jsonRequest(
        "POST",
        { reason: "Copyright claim." },
        moderator.tokens.accessToken,
        `${BASE}/${created.item.id}/takedown`,
      ),
      itemContext(created.item.id),
    );
    const payload = (await response.json()) as ItemPayload;

    expect(response.status).toBe(200);
    expect(payload.item).toMatchObject({ status: "removed", removalReason: "Copyright claim." });

    const event = getContentAuditStore().events.find(
      (entry) => entry.action === "content_item.removed",
    );

    expect(event?.reason).toBe("Copyright claim.");
  });

  it("refuses a content-review-only admin the takedown with 403", async () => {
    const authorToken = await accessTokenFor(["scholar"]);
    const created = await createOwnedDraft(authorToken);
    const reviewerToken = await accessTokenFor([], "01712345692", true);

    const response = await takedownItemRoute(
      jsonRequest("POST", { reason: "Policy" }, reviewerToken, `${BASE}/${created.item.id}/takedown`),
      itemContext(created.item.id),
    );
    const payload = (await response.json()) as ErrorPayload;

    expect(response.status).toBe(403);
    expect(payload.error.code).toBe("CONTENT_FORBIDDEN");
  });

  it("rejects a takedown without a stated reason with 400", async () => {
    const authorToken = await accessTokenFor(["scholar"]);
    const created = await createOwnedDraft(authorToken);
    const moderator = await provisionScopedStaff("moderation", "01712345693");

    const response = await takedownItemRoute(
      jsonRequest(
        "POST",
        { reason: "" },
        moderator.tokens.accessToken,
        `${BASE}/${created.item.id}/takedown`,
      ),
      itemContext(created.item.id),
    );
    const payload = (await response.json()) as ErrorPayload;

    expect(response.status).toBe(400);
    expect(payload.error.code).toBe("CONTENT_VALIDATION_FAILED");
  });

  it("returns 404 when a moderator takes down an unknown item", async () => {
    const moderator = await provisionScopedStaff("moderation", "01712345694");

    const response = await takedownItemRoute(
      jsonRequest("POST", { reason: "Policy" }, moderator.tokens.accessToken, `${BASE}/missing/takedown`),
      itemContext("missing"),
    );
    const payload = (await response.json()) as ErrorPayload;

    expect(response.status).toBe(404);
    expect(payload.error.code).toBe("CONTENT_ITEM_NOT_FOUND");
  });

  it("unpublishes a published item for a content reviewer and journals it", async () => {
    await getMemoryContentRepository().createItem({
      id: "pub-1",
      title: "Published",
      abstract: "Abstract",
      summaryBn: "সারসংক্ষেপ",
      sourceLanguage: "en",
      tags: [],
      status: "published",
      publishedAt: "2026-01-01T00:00:00.000Z",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    const reviewerToken = await accessTokenFor([], "01712345695", true);

    const response = await unpublishItemRoute(
      jsonRequest("POST", undefined, reviewerToken, `${BASE}/pub-1/unpublish`),
      itemContext("pub-1"),
    );
    const payload = (await response.json()) as ItemPayload;

    expect(response.status).toBe(200);
    expect(payload.item.status).toBe("draft");
    expect(payload.item.publishedAt).toBeUndefined();
    expect(getContentAuditStore().events.map((event) => event.action)).toContain(
      "content_item.unpublished",
    );
  });

  it("refuses a scholar the unpublish with 403", async () => {
    const token = await accessTokenFor(["scholar"]);
    const created = await createOwnedDraft(token);

    const response = await unpublishItemRoute(
      jsonRequest("POST", undefined, token, `${BASE}/${created.item.id}/unpublish`),
      itemContext(created.item.id),
    );
    const payload = (await response.json()) as ErrorPayload;

    expect(response.status).toBe(403);
    expect(payload.error.code).toBe("CONTENT_FORBIDDEN");
  });
});

/**
 * US-12.7 — the editorial team corrects a published item's notes after release. The correction is a
 * narrow post-publish edit (`PATCH …/notes`): the item stays published, only the corrected fields
 * change, and any other status is refused.
 */
describe("content correction routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetContentStoreForTesting();
    resetStaffScopeRepositoryForTesting();
  });

  /** A published item seeded straight into the store — the correction path only admits `published`. */
  async function seedPublishedItem() {
    const item = {
      id: "pub-notes-1",
      title: "Published",
      abstract: "Abstract",
      summaryBn: "সারসংক্ষেপ",
      sourceLanguage: "en",
      tags: [],
      status: "published" as const,
      paperDoi: "10.1000/xyz",
      publishedAt: "2026-01-01T00:00:00.000Z",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };

    await getMemoryContentRepository().createItem(item);

    return item;
  }

  it("rejects an unauthenticated correction with 401", async () => {
    const response = await correctNotesRoute(
      jsonRequest("PATCH", { notesEn: "x" }, undefined, `${BASE}/pub-notes-1/notes`),
      itemContext("pub-notes-1"),
    );
    const payload = (await response.json()) as ErrorPayload;

    expect(response.status).toBe(401);
    expect(payload.error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("refuses a scholar the correction with 403", async () => {
    await seedPublishedItem();
    const token = await accessTokenFor(["scholar"]);

    const response = await correctNotesRoute(
      jsonRequest("PATCH", { notesEn: "x" }, token, `${BASE}/pub-notes-1/notes`),
      itemContext("pub-notes-1"),
    );
    const payload = (await response.json()) as ErrorPayload;

    expect(response.status).toBe(403);
    expect(payload.error.code).toBe("CONTENT_FORBIDDEN");
  });

  it("corrects the notes on a published item without reopening review", async () => {
    await seedPublishedItem();
    const reviewerToken = await accessTokenFor([], "01712345696", true);

    const response = await correctNotesRoute(
      jsonRequest("PATCH", { notesEn: "Corrected note" }, reviewerToken, `${BASE}/pub-notes-1/notes`),
      itemContext("pub-notes-1"),
    );
    const payload = (await response.json()) as ItemPayload;

    expect(response.status).toBe(200);
    expect(payload.item).toMatchObject({ status: "published", notesEn: "Corrected note" });
  });

  it("refuses to correct an item that is not published with 409", async () => {
    const authorToken = await accessTokenFor(["scholar"]);
    const createResponse = await createItemRoute(
      jsonRequest("POST", { title: "T", abstract: "A", summaryBn: "S" }, authorToken),
    );
    const created = (await createResponse.json()) as ItemPayload;
    const reviewerToken = await accessTokenFor([], "01712345697", true);

    const response = await correctNotesRoute(
      jsonRequest("PATCH", { notesEn: "x" }, reviewerToken, `${BASE}/${created.item.id}/notes`),
      itemContext(created.item.id),
    );
    const payload = (await response.json()) as ErrorPayload;

    expect(response.status).toBe(409);
    expect(payload.error.code).toBe("CONTENT_CONFLICT");
  });
});

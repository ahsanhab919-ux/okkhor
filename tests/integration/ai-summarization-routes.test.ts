import { NextRequest } from "next/server";
import { vi } from "vitest";

import { getContentItem, listPublishedItems } from "@/src/modules/content/application/content-service";
import { resetContentStoreForTesting } from "@/src/modules/content/infrastructure/content-store";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import type { MemberAccessClaims, UserRole } from "@/src/modules/identity/domain/auth-types";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";

import { PATCH as updateItemRoute } from "@/app/api/content/items/[id]/route";
import { POST as createItemRoute } from "@/app/api/content/items/route";

const BASE = "http://localhost/api/content/items";

/** A member principal's access claims for a direct-service `ContentAuthor` (D5: `claims` is the source). */
function memberClaims(sub: string, roles: UserRole[]): MemberAccessClaims {
  return {
    sub,
    sessionId: "session-" + sub,
    aud: "member",
    roles,
    emailVerified: true,
    type: "access",
  };
}

type ItemPayload = {
  item: { id: string; status: string; updatedAt: string; summaryBn: string };
  summary?: { summaryEn?: string; summaryBn?: string };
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

async function accessTokenFor(roles: UserRole[]) {
  const result = await provisionUser({
    email: "member-01712345678@example.com",
    phoneNumber: "01712345678",
    displayName: "Studio Author",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles,
  });

  return {
    token: result.tokens.accessToken,
    actor: {
      id: result.user.id,
      roles: result.user.roles,
      claims: memberClaims(result.user.id, result.user.roles),
    },
  };
}

describe("ai summarization routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetContentStoreForTesting();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("generates and persists a Bangla summary and returns the English preview on submit", async () => {
    const { token, actor } = await accessTokenFor(["scholar"]);
    const response = await createItemRoute(
      jsonRequest("POST", { title: "T", abstract: "A", status: "submitted" }, token),
    );
    const payload = (await response.json()) as ItemPayload;

    expect(response.status).toBe(201);
    expect(payload.item.status).toBe("submitted");
    expect(payload.item.summaryBn).not.toBe("");
    expect(payload.summary?.summaryEn).toBeTruthy();

    const stored = await getContentItem(actor, payload.item.id);

    expect(stored.summaryBn).toBe(payload.item.summaryBn);
  });

  it("keeps the author's summary but still returns the English preview", async () => {
    const { token } = await accessTokenFor(["scholar"]);
    const authorSummary = "আমার নিজের সারসংক্ষেপ";
    const response = await createItemRoute(
      jsonRequest("POST", { title: "T", abstract: "A", status: "submitted", summaryBn: authorSummary }, token),
    );
    const payload = (await response.json()) as ItemPayload;

    expect(response.status).toBe(201);
    expect(payload.item.summaryBn).toBe(authorSummary);
    expect(payload.summary?.summaryEn).toBeTruthy();
  });

  it("generates a summary when a draft is submitted through PATCH", async () => {
    const { token } = await accessTokenFor(["scholar"]);
    const draftResponse = await createItemRoute(jsonRequest("POST", { title: "T", abstract: "A" }, token));
    const draft = (await draftResponse.json()) as ItemPayload;

    expect(draft.item.summaryBn).toBe("");

    const submitResponse = await updateItemRoute(
      jsonRequest("PATCH", { status: "submitted", updatedAt: draft.item.updatedAt }, token, `${BASE}/${draft.item.id}`),
      itemContext(draft.item.id),
    );
    const submitted = (await submitResponse.json()) as ItemPayload;

    expect(submitResponse.status).toBe(200);
    expect(submitted.item.status).toBe("submitted");
    expect(submitted.item.summaryBn).not.toBe("");
    expect(submitted.summary?.summaryEn).toBeTruthy();
  });

  it("blocks submit, keeps the item a draft, and returns 502 when the provider fails", async () => {
    const { token, actor } = await accessTokenFor(["scholar"]);
    const draftResponse = await createItemRoute(jsonRequest("POST", { title: "T", abstract: "A" }, token));
    const draft = (await draftResponse.json()) as ItemPayload;

    vi.stubEnv("AI_SUMMARY_DRIVER", "gemini");
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    const submitResponse = await updateItemRoute(
      jsonRequest("PATCH", { status: "submitted", updatedAt: draft.item.updatedAt }, token, `${BASE}/${draft.item.id}`),
      itemContext(draft.item.id),
    );
    const payload = (await submitResponse.json()) as ErrorPayload;

    expect(submitResponse.status).toBe(502);
    expect(payload.error.code).toBe("AI_SUMMARY_FAILED");

    const stored = await getContentItem(actor, draft.item.id);

    expect(stored.status).toBe("draft");

    const page = await listPublishedItems({ limit: 10 });

    expect(page.items.map((item) => item.id)).not.toContain(draft.item.id);
  });

  it("does not generate a summary when a draft is edited without submitting", async () => {
    const { token } = await accessTokenFor(["scholar"]);
    const draftResponse = await createItemRoute(jsonRequest("POST", { title: "T", abstract: "A" }, token));
    const draft = (await draftResponse.json()) as ItemPayload;

    const editResponse = await updateItemRoute(
      jsonRequest("PATCH", { title: "Edited", updatedAt: draft.item.updatedAt }, token, `${BASE}/${draft.item.id}`),
      itemContext(draft.item.id),
    );
    const edited = (await editResponse.json()) as ItemPayload;

    expect(editResponse.status).toBe(200);
    expect(edited.summary).toBeUndefined();
    expect(edited.item.summaryBn).toBe("");
  });

  it("saves a draft without a Bangla summary", async () => {
    const { token } = await accessTokenFor(["scholar"]);
    const response = await createItemRoute(jsonRequest("POST", { title: "T", abstract: "A" }, token));
    const payload = (await response.json()) as ItemPayload;

    expect(response.status).toBe(201);
    expect(payload.item.status).toBe("draft");
    expect(payload.item.summaryBn).toBe("");
  });

  it("rejects a learner with 403 and an anonymous caller with 401", async () => {
    const { token: learnerToken } = await accessTokenFor(["learner"]);
    const learnerResponse = await createItemRoute(
      jsonRequest("POST", { title: "T", abstract: "A", status: "submitted" }, learnerToken),
    );
    const learnerPayload = (await learnerResponse.json()) as ErrorPayload;

    expect(learnerResponse.status).toBe(403);
    expect(learnerPayload.error.code).toBe("CONTENT_FORBIDDEN");

    const anonymousResponse = await createItemRoute(
      jsonRequest("POST", { title: "T", abstract: "A", status: "submitted" }),
    );
    const anonymousPayload = (await anonymousResponse.json()) as ErrorPayload;

    expect(anonymousResponse.status).toBe(401);
    expect(anonymousPayload.error.code).toBe("AUTH_UNAUTHORIZED");
  });
});

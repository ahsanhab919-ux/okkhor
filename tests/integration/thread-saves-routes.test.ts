import { NextRequest } from "next/server";

import { POST as createThreadRoute } from "@/app/api/community/threads/route";
import { POST as saveRoute } from "@/app/api/community/threads/[id]/save/route";
import { listSavedThreads } from "@/src/modules/community/application/community-service";
import { resetCommunityStoreForTesting } from "@/src/modules/community/infrastructure/community-store";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";

const THREADS_URL = "http://localhost/api/community/threads";

/** A member-learner's access claims, for the direct `listSavedThreads` calls (D5: `claims` is the source). */
function memberClaims(sub: string): AccessClaims {
  return {
    sub,
    sessionId: "s-" + sub,
    emailVerified: true,
    aud: "member",
    roles: ["learner"],
    type: "access",
  };
}

type ErrorPayload = {
  error: { code: string };
};

type SavePayload = {
  save: { threadId: string; saved: boolean };
};

function jsonRequest(method: string, body?: unknown, token?: string, url: string = THREADS_URL) {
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

function threadContext(id: string) {
  return { params: Promise.resolve({ id }) };
}

async function persona(phoneNumber: string) {
  const result = await provisionUser({
    email: "member-" + (phoneNumber) + "@example.com",
    phoneNumber,
    displayName: "Community Member",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: ["learner"],
  });

  return { token: result.tokens.accessToken, userId: result.user.id };
}

async function seedThread(token: string, title = "Indus Valley thread") {
  const response = await createThreadRoute(jsonRequest("POST", { title, body: "Body" }, token));

  return ((await response.json()) as { thread: { id: string } }).thread.id;
}

describe("community thread save routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetCommunityStoreForTesting();
  });

  it("rejects an unauthenticated save with 401", async () => {
    const response = await saveRoute(jsonRequest("POST", { saved: true }), threadContext("t1"));

    expect(response.status).toBe(401);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("saves then unsaves idempotently, a repeat adding no row", async () => {
    const member = await persona("01712345678");
    const threadId = await seedThread(member.token);

    const saved = await saveRoute(
      jsonRequest("POST", { saved: true }, member.token),
      threadContext(threadId),
    );
    expect(saved.status).toBe(200);
    expect(((await saved.json()) as SavePayload).save).toEqual({ threadId, saved: true });

    const repeat = await saveRoute(
      jsonRequest("POST", { saved: true }, member.token),
      threadContext(threadId),
    );
    expect(((await repeat.json()) as SavePayload).save).toEqual({ threadId, saved: true });

    // The repeat did not add a second row.
    expect(
      await listSavedThreads({ id: member.userId, roles: ["learner"], claims: memberClaims(member.userId) }),
    ).toHaveLength(1);

    const unsaved = await saveRoute(
      jsonRequest("POST", { saved: false }, member.token),
      threadContext(threadId),
    );
    expect(((await unsaved.json()) as SavePayload).save).toEqual({ threadId, saved: false });
    expect(
      await listSavedThreads({ id: member.userId, roles: ["learner"], claims: memberClaims(member.userId) }),
    ).toEqual([]);
  });

  it("rejects a missing or non-boolean saved value with 400", async () => {
    const member = await persona("01712345678");
    const threadId = await seedThread(member.token);

    const missing = await saveRoute(jsonRequest("POST", {}, member.token), threadContext(threadId));
    expect(missing.status).toBe(400);
    expect(((await missing.json()) as ErrorPayload).error.code).toBe("COMMUNITY_VALIDATION_FAILED");

    const nonBoolean = await saveRoute(
      jsonRequest("POST", { saved: "yes" }, member.token),
      threadContext(threadId),
    );
    expect(nonBoolean.status).toBe(400);
    expect(((await nonBoolean.json()) as ErrorPayload).error.code).toBe(
      "COMMUNITY_VALIDATION_FAILED",
    );
  });

  it("returns 404 when saving an unknown thread", async () => {
    const member = await persona("01712345678");

    const response = await saveRoute(
      jsonRequest("POST", { saved: true }, member.token),
      threadContext("missing"),
    );

    expect(response.status).toBe(404);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("COMMUNITY_THREAD_NOT_FOUND");
  });

  it("scopes the saved list to the caller, so member B never sees member A's saves", async () => {
    const first = await persona("01712345678");
    const second = await persona("01719876543");
    const threadId = await seedThread(first.token);

    await saveRoute(jsonRequest("POST", { saved: true }, first.token), threadContext(threadId));

    expect(
      await listSavedThreads({ id: first.userId, roles: ["learner"], claims: memberClaims(first.userId) }),
    ).toHaveLength(1);
    expect(
      await listSavedThreads({ id: second.userId, roles: ["learner"], claims: memberClaims(second.userId) }),
    ).toEqual([]);
  });
});

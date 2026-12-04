import { NextRequest } from "next/server";

import { GET as listThreadsRoute, POST as createThreadRoute } from "@/app/api/community/threads/route";
import { POST as voteRoute } from "@/app/api/community/threads/[id]/vote/route";
import { resetCommunityStoreForTesting } from "@/src/modules/community/infrastructure/community-store";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";

const THREADS_URL = "http://localhost/api/community/threads";

type ErrorPayload = {
  error: { code: string };
};

type VotePayload = {
  vote: { threadId: string; score: number; myVote: 1 | -1 | 0 };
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

describe("community ranking routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetCommunityStoreForTesting();
  });

  it("rejects an unauthenticated vote with 401", async () => {
    const response = await voteRoute(jsonRequest("POST", { value: 1 }), threadContext("t1"));

    expect(response.status).toBe(401);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("records, changes, and clears a member's vote idempotently", async () => {
    const member = await persona("01712345678");
    const threadId = await seedThread(member.token);

    const up = await voteRoute(jsonRequest("POST", { value: 1 }, member.token), threadContext(threadId));
    expect(up.status).toBe(200);
    expect(((await up.json()) as VotePayload).vote).toEqual({ threadId, score: 1, myVote: 1 });

    // A repeat up-vote is a no-op at the score level.
    const repeat = await voteRoute(jsonRequest("POST", { value: 1 }, member.token), threadContext(threadId));
    expect(((await repeat.json()) as VotePayload).vote).toEqual({ threadId, score: 1, myVote: 1 });

    const down = await voteRoute(jsonRequest("POST", { value: -1 }, member.token), threadContext(threadId));
    expect(((await down.json()) as VotePayload).vote).toEqual({ threadId, score: -1, myVote: -1 });

    const cleared = await voteRoute(jsonRequest("POST", { value: 0 }, member.token), threadContext(threadId));
    expect(((await cleared.json()) as VotePayload).vote).toEqual({ threadId, score: 0, myVote: 0 });
  });

  it("sums two members' votes and exposes the score on the list read", async () => {
    const first = await persona("01712345678");
    const second = await persona("01719876543");
    const threadId = await seedThread(first.token);

    await voteRoute(jsonRequest("POST", { value: 1 }, first.token), threadContext(threadId));
    await voteRoute(jsonRequest("POST", { value: 1 }, second.token), threadContext(threadId));

    const list = await listThreadsRoute(jsonRequest("GET", undefined, first.token));
    const payload = (await list.json()) as { threads: { id: string; score: number }[] };

    expect(payload.threads[0]).toMatchObject({ id: threadId, score: 2 });
  });

  it("rejects an invalid vote value with 400", async () => {
    const member = await persona("01712345678");
    const threadId = await seedThread(member.token);

    const response = await voteRoute(jsonRequest("POST", { value: 3 }, member.token), threadContext(threadId));

    expect(response.status).toBe(400);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("COMMUNITY_VALIDATION_FAILED");
  });

  it("returns 404 when voting on an unknown thread", async () => {
    const member = await persona("01712345678");
    const response = await voteRoute(
      jsonRequest("POST", { value: 1 }, member.token),
      threadContext("missing"),
    );

    expect(response.status).toBe(404);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("COMMUNITY_THREAD_NOT_FOUND");
  });

  it("honours the `top` sort on the list read", async () => {
    const member = await persona("01712345678");
    const quiet = await seedThread(member.token, "Quiet thread");
    const popular = await seedThread(member.token, "Popular thread");
    await voteRoute(jsonRequest("POST", { value: 1 }, member.token), threadContext(popular));

    const list = await listThreadsRoute(
      jsonRequest("GET", undefined, member.token, `${THREADS_URL}?sort=top`),
    );
    const payload = (await list.json()) as { threads: { id: string }[] };

    expect(payload.threads.map((thread) => thread.id)).toEqual([popular, quiet]);
  });
});

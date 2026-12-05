import { NextRequest } from "next/server";

import { POST as postFeedbackRoute } from "@/app/api/feedback/route";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import {
  getFeedbackStore,
  resetFeedbackStoreForTesting,
} from "@/src/modules/feedback/infrastructure/feedback-store";

const FEEDBACK_URL = "http://localhost/api/feedback";

type ErrorPayload = {
  error: { code: string };
};

function jsonRequest(body?: unknown, token?: string) {
  const request = new NextRequest(FEEDBACK_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (token) {
    request.cookies.set(ACCESS_TOKEN_COOKIE, token);
  }

  return request;
}

async function persona(phoneNumber: string) {
  const result = await provisionUser({
    email: "member-" + (phoneNumber) + "@example.com",
    phoneNumber,
    displayName: "Feedback Member",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: ["learner"],
  });

  return { token: result.tokens.accessToken, userId: result.user.id };
}

describe("feedback routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetFeedbackStoreForTesting();
  });

  it("rejects an unauthenticated submission with 401", async () => {
    const response = await postFeedbackRoute(jsonRequest({ message: "Hello" }));

    expect(response.status).toBe(401);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("records an authenticated submission and returns it with 201", async () => {
    const member = await persona("01712345678");

    const response = await postFeedbackRoute(
      jsonRequest({ category: "bug", message: "Charts do not load.", email: "scholar@example.ok" }, member.token),
    );
    const payload = (await response.json()) as {
      submission: { id: string; authorId: string; category: string; message: string; createdAt: string };
    };

    expect(response.status).toBe(201);
    expect(payload.submission.authorId).toBe(member.userId);
    expect(payload.submission.category).toBe("bug");
    expect(payload.submission.message).toBe("Charts do not load.");
    expect(payload.submission.id).toHaveLength(36);

    expect(getFeedbackStore().submissions).toHaveLength(1);
    expect(getFeedbackStore().submissions[0]?.contactEmail).toBe("scholar@example.ok");
  });

  it("defaults a category-less submission to general", async () => {
    const member = await persona("01712345678");

    const response = await postFeedbackRoute(jsonRequest({ message: "A general note." }, member.token));
    const payload = (await response.json()) as { submission: { category: string } };

    expect(response.status).toBe(201);
    expect(payload.submission.category).toBe("general");
  });

  it("rejects an empty message with 400 and stores nothing", async () => {
    const member = await persona("01712345678");

    const response = await postFeedbackRoute(jsonRequest({ message: "" }, member.token));

    expect(response.status).toBe(400);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("FEEDBACK_VALIDATION_FAILED");
    expect(getFeedbackStore().submissions).toHaveLength(0);
  });

  it("keeps each member's submissions attributable", async () => {
    const memberA = await persona("01712345678");
    const memberB = await persona("01798765432");

    await postFeedbackRoute(jsonRequest({ message: "From A" }, memberA.token));
    await postFeedbackRoute(jsonRequest({ message: "From B" }, memberB.token));

    const stored = getFeedbackStore().submissions;

    expect(stored).toHaveLength(2);
    expect(stored.find((entry) => entry.message === "From A")?.authorId).toBe(memberA.userId);
    expect(stored.find((entry) => entry.message === "From B")?.authorId).toBe(memberB.userId);
  });
});

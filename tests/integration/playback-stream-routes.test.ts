import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DELETE as releaseStreamRoute } from "@/app/api/playback/stream/[id]/route";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { openStream } from "@/src/modules/playback-streams/application/playback-stream-service";
import { resetPlaybackStreamStoreForTesting } from "@/src/modules/playback-streams/infrastructure/playback-stream-store";

const STREAM_URL = "http://localhost/api/playback/stream/stream-1";

type ErrorPayload = { error: { code: string } };

function deleteRequest(token?: string) {
  const request = new NextRequest(STREAM_URL, { method: "DELETE" });

  if (token) {
    request.cookies.set(ACCESS_TOKEN_COOKIE, token);
  }

  return request;
}

function idContext(id: string) {
  return { params: Promise.resolve({ id }) };
}

async function persona(phoneNumber: string) {
  const result = await provisionUser({
    email: `stream-${phoneNumber}@example.com`,
    phoneNumber,
    displayName: "Stream Member",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: ["learner"],
  });

  return { token: result.tokens.accessToken, userId: result.user.id };
}

describe("playback stream routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetPlaybackStreamStoreForTesting();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects an unauthenticated release with 401", async () => {
    const response = await releaseStreamRoute(deleteRequest(), idContext("stream-1"));

    expect(response.status).toBe(401);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("lets the owner release their own stream", async () => {
    const owner = await persona("01710000001");
    const record = await openStream({ id: owner.userId, roles: ["learner"] }, { episodeId: "ep-1" });

    const response = await releaseStreamRoute(deleteRequest(owner.token), idContext(record.id));

    expect(response.status).toBe(200);
    expect((await response.json()) as { released: boolean }).toMatchObject({ released: true });
  });

  it("refuses to release another member's stream with 403 and leaves it open", async () => {
    const owner = await persona("01710000001");
    const intruder = await persona("01710000002");
    const record = await openStream({ id: owner.userId, roles: ["learner"] }, { episodeId: "ep-1" });

    const denied = await releaseStreamRoute(deleteRequest(intruder.token), idContext(record.id));

    expect(denied.status).toBe(403);
    expect(((await denied.json()) as ErrorPayload).error.code).toBe("PLAYBACK_STREAM_FORBIDDEN");

    // The owner still holds the stream: the rejected release did not terminate it.
    const ownerRelease = await releaseStreamRoute(deleteRequest(owner.token), idContext(record.id));

    expect(ownerRelease.status).toBe(200);
    expect((await ownerRelease.json()) as { released: boolean }).toMatchObject({ released: true });
  });
});

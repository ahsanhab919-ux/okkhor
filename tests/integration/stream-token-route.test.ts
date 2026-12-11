import { generateKeyPairSync } from "node:crypto";

import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST as streamToken } from "@/app/api/media/stream/[episodeId]/token/route";
import type { Episode } from "@/src/modules/episodes/domain/episode-types";
import { getEpisodeRepository } from "@/src/modules/episodes/infrastructure/episode-repository";
import { resetEpisodeStoreForTesting } from "@/src/modules/episodes/infrastructure/episode-store";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import { resetMembershipStoreForTesting } from "@/src/modules/membership/infrastructure/membership-store";
import { openStream } from "@/src/modules/playback-streams/application/playback-stream-service";
import { resetPlaybackStreamStoreForTesting } from "@/src/modules/playback-streams/infrastructure/playback-stream-store";

const { privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});

function configureStream() {
  vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "acct");
  vi.stubEnv("CLOUDFLARE_STREAM_API_TOKEN", "api-token");
  vi.stubEnv("CLOUDFLARE_STREAM_SIGNING_KEY_ID", "kid-1");
  vi.stubEnv("CLOUDFLARE_STREAM_SIGNING_KEY", privateKey);
  vi.stubEnv("CLOUDFLARE_STREAM_CUSTOMER_CODE", "code");
  vi.stubEnv("CLOUDFLARE_STREAM_WEBHOOK_SECRET", "whsec");
}

function streamEpisode(overrides: Partial<Episode> = {}): Episode {
  const now = "2026-01-01T00:00:00.000Z";

  return {
    id: "ep-1",
    researchItemId: "paper-1",
    title: "Paid stream",
    narrationLanguage: "en",
    accessLevel: "members_only",
    videoProvider: "stream",
    videoReference: "stream-uid-1",
    durationSeconds: 600,
    discipline: "oceanography",
    notesEn: "Notes.",
    notesBn: "নোট।",
    tags: [],
    captionTracks: [],
    status: "published",
    approvedBy: "publisher-1",
    publishedAt: now,
    reviewedAt: now,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function context(episodeId: string) {
  return { params: Promise.resolve({ episodeId }) };
}

function request(token?: string) {
  const req = new NextRequest("http://localhost/api/media/stream/ep-1/token", { method: "POST" });

  if (token) {
    req.cookies.set(ACCESS_TOKEN_COOKIE, token);
  }

  return req;
}

async function memberWithAccess(phone: string) {
  const session = await provisionUser({
    email: `member-${phone}@example.com`,
    phoneNumber: phone,
    displayName: "Member",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: ["learner"],
  });

  await getMembershipRepository().upsertMembership({
    userId: session.user.id,
    accessStartsAt: "2026-01-01T00:00:00.000Z",
    accessEndsAt: "2999-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  });

  return session;
}

describe("POST /api/media/stream/[episodeId]/token", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetEpisodeStoreForTesting();
    resetMembershipStoreForTesting();
    resetPlaybackStreamStoreForTesting();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns 403 for a signed-out visitor", async () => {
    await getEpisodeRepository().saveEpisode(streamEpisode());
    configureStream();

    expect((await streamToken(request(), context("ep-1"))).status).toBe(403);
  });

  it("returns 403 for a member with no admitted stream, then 200 with a token once one opens", async () => {
    await getEpisodeRepository().saveEpisode(streamEpisode());
    configureStream();
    const session = await memberWithAccess("01710000071");

    expect((await streamToken(request(session.tokens.accessToken), context("ep-1"))).status).toBe(403);

    await openStream({ id: session.user.id, roles: ["learner"] }, { episodeId: "ep-1" });

    const response = await streamToken(request(session.tokens.accessToken), context("ep-1"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(typeof body.token).toBe("string");
    expect(body.customerCode).toBe("code");
    expect(body.token).not.toContain("api-token");
  });

  it("returns 404 for an episode that is not a Stream title", async () => {
    await getEpisodeRepository().saveEpisode(
      streamEpisode({ videoProvider: "hls", videoReference: "media/ep-1/hls/master.m3u8" }),
    );
    configureStream();

    expect((await streamToken(request(), context("ep-1"))).status).toBe(404);
  });

  it("returns 503 when Stream is unconfigured", async () => {
    await getEpisodeRepository().saveEpisode(streamEpisode({ accessLevel: "free" }));
    vi.stubEnv("CLOUDFLARE_STREAM_CUSTOMER_CODE", "");

    expect((await streamToken(request(), context("ep-1"))).status).toBe(503);
  });
});

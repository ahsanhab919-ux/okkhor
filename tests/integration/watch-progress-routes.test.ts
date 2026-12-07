import { NextRequest } from "next/server";

import { POST as recordProgressRoute } from "@/app/api/watch/progress/route";
import type { Episode } from "@/src/modules/episodes/domain/episode-types";
import {
  getMemoryEpisodeRepository,
  resetEpisodeStoreForTesting,
} from "@/src/modules/episodes/infrastructure/episode-store";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import {
  getMemoryWatchProgressRepository,
  resetWatchProgressStoreForTesting,
} from "@/src/modules/watch-progress/infrastructure/watch-progress-store";

const PROGRESS_URL = "http://localhost/api/watch/progress";

type ErrorPayload = {
  error: { code: string };
};

function jsonRequest(body: unknown, token?: string) {
  const request = new NextRequest(PROGRESS_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (token) {
    request.cookies.set(ACCESS_TOKEN_COOKIE, token);
  }

  return request;
}

async function member(phoneNumber: string) {
  const result = await provisionUser({
    email: "member-" + (phoneNumber) + "@example.com",
    phoneNumber,
    displayName: "Watch Member",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: ["learner"],
  });

  return { token: result.tokens.accessToken, userId: result.user.id };
}

function episode(overrides: Partial<Episode> & { id: string }): Episode {
  return {
    researchItemId: "paper-1",
    title: "Reading sediment cores",
    narrationLanguage: "en",
    videoProvider: "url",
    videoReference: "https://cdn.example.test/episode-1.mp4",
    durationSeconds: 420,
    accessLevel: "free",
    status: "published",
    discipline: "oceanography",
    notesEn: "The cores record abrupt shifts in circulation.",
    notesBn: "কোরগুলো স্রোতের আকস্মিক পরিবর্তন ধরে রাখে।",
    tags: [],
    captionTracks: [],
    approvedBy: "u-admin",
    publishedAt: "2026-01-01T00:00:00.000Z",
    reviewedAt: "2026-01-01T00:00:00.000Z",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("watch progress route", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetEpisodeStoreForTesting();
    resetWatchProgressStoreForTesting();
  });

  it("rejects an unauthenticated write with 401", async () => {
    const response = await recordProgressRoute(
      jsonRequest({ episodeId: "ep-1", positionSeconds: 10 }),
    );

    expect(response.status).toBe(401);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("rejects an invalid payload with 400", async () => {
    const actor = await member("01712345678");
    const response = await recordProgressRoute(
      jsonRequest({ episodeId: "", positionSeconds: 10 }, actor.token),
    );

    expect(response.status).toBe(400);
    expect(((await response.json()) as ErrorPayload).error.code).toBe(
      "WATCH_PROGRESS_VALIDATION_FAILED",
    );
  });

  it("rejects telemetry for an unknown episode with 404", async () => {
    const actor = await member("01712345678");
    const response = await recordProgressRoute(
      jsonRequest({ episodeId: "ep-missing", positionSeconds: 10 }, actor.token),
    );

    expect(response.status).toBe(404);
    expect(((await response.json()) as ErrorPayload).error.code).toBe(
      "WATCH_PROGRESS_EPISODE_NOT_FOUND",
    );
  });

  it("rejects telemetry for an unpublished episode with 404", async () => {
    const actor = await member("01712345678");

    await getMemoryEpisodeRepository().saveEpisode(
      episode({ id: "ep-draft", status: "draft", publishedAt: undefined, reviewedAt: undefined, approvedBy: undefined }),
    );

    const response = await recordProgressRoute(
      jsonRequest({ episodeId: "ep-draft", positionSeconds: 10 }, actor.token),
    );

    expect(response.status).toBe(404);
    expect(((await response.json()) as ErrorPayload).error.code).toBe(
      "WATCH_PROGRESS_EPISODE_NOT_FOUND",
    );
  });

  it("records progress for a published episode and keeps completion sticky", async () => {
    const actor = await member("01712345678");

    await getMemoryEpisodeRepository().saveEpisode(episode({ id: "ep-1" }));

    const first = await recordProgressRoute(
      jsonRequest({ episodeId: "ep-1", positionSeconds: 120, completed: true }, actor.token),
    );
    const firstBody = (await first.json()) as {
      progress: { positionSeconds: number; completedAt?: string };
    };

    expect(first.status).toBe(200);
    expect(firstBody.progress.positionSeconds).toBe(120);
    expect(firstBody.progress.completedAt).toBeTruthy();

    const second = await recordProgressRoute(
      jsonRequest({ episodeId: "ep-1", positionSeconds: 300 }, actor.token),
    );
    const secondBody = (await second.json()) as {
      progress: { positionSeconds: number; completedAt?: string };
    };

    expect(secondBody.progress.positionSeconds).toBe(300);
    expect(secondBody.progress.completedAt).toBe(firstBody.progress.completedAt);

    const stored = await getMemoryWatchProgressRepository().getProgress(actor.userId, "ep-1");

    expect(stored?.positionSeconds).toBe(300);
  });
});

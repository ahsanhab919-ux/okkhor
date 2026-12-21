import { NextRequest } from "next/server";

import { DELETE as removeProgressRoute, POST as recordProgressRoute } from "@/app/api/watch/progress/route";
import { listEpisodeIdsByResearchItemId } from "@/src/modules/episodes/application/episode-service";
import type { Episode } from "@/src/modules/episodes/domain/episode-types";
import {
  getMemoryEpisodeRepository,
  resetEpisodeStoreForTesting,
} from "@/src/modules/episodes/infrastructure/episode-store";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import {
  getMemoryContentRepository,
  resetContentStoreForTesting,
} from "@/src/modules/content/infrastructure/content-store";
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

function deleteRequest(query = "", token?: string) {
  const request = new NextRequest(`${PROGRESS_URL}${query}`, { method: "DELETE" });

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

async function publishedPaper(id: string) {
  await getMemoryContentRepository().createItem({
    id,
    title: `Paper ${id}`,
    abstract: "Abstract",
    summaryBn: "সারসংক্ষেপ",
    sourceLanguage: "en",
    tags: ["oceanography"],
    status: "published",
    publishedAt: "2026-01-01T00:00:00.000Z",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  });
}

async function seedProgress(userId: string, episodeId: string) {
  await getMemoryWatchProgressRepository().saveProgress({
    userId,
    episodeId,
    positionSeconds: 10,
    updatedAt: "2026-01-01T00:00:00.000Z",
  });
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

describe("watch progress removal route", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetEpisodeStoreForTesting();
    resetWatchProgressStoreForTesting();
    resetContentStoreForTesting();
  });

  it("rejects an unauthenticated delete with 401", async () => {
    const response = await removeProgressRoute(deleteRequest());

    expect(response.status).toBe(401);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("removes one title's history and reports the count, uncached", async () => {
    const actor = await member("01712345678");
    await publishedPaper("paper-1");
    await getMemoryEpisodeRepository().saveEpisode(episode({ id: "ep-1" }));
    await getMemoryEpisodeRepository().saveEpisode(episode({ id: "ep-2", researchItemId: "paper-2" }));
    await seedProgress(actor.userId, "ep-1");
    await seedProgress(actor.userId, "ep-2");

    const response = await removeProgressRoute(deleteRequest("?itemId=paper-1", actor.token));

    expect(response.status).toBe(200);
    expect(((await response.json()) as { removed: number }).removed).toBe(1);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await getMemoryWatchProgressRepository().getProgress(actor.userId, "ep-1")).toBeUndefined();
    expect(await getMemoryWatchProgressRepository().getProgress(actor.userId, "ep-2")).toBeTruthy();
  });

  it("clears the whole history when itemId is absent, uncached", async () => {
    const actor = await member("01712345678");
    await seedProgress(actor.userId, "ep-1");
    await seedProgress(actor.userId, "ep-2");

    const response = await removeProgressRoute(deleteRequest("", actor.token));

    expect(response.status).toBe(200);
    expect(((await response.json()) as { removed: number }).removed).toBe(2);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await getMemoryWatchProgressRepository().getProgress(actor.userId, "ep-1")).toBeUndefined();
    expect(await getMemoryWatchProgressRepository().getProgress(actor.userId, "ep-2")).toBeUndefined();
  });

  it("rejects a present-but-blank itemId with 400 and leaves the history intact", async () => {
    const actor = await member("01712345678");
    await seedProgress(actor.userId, "ep-1");

    const response = await removeProgressRoute(deleteRequest("?itemId=", actor.token));

    expect(response.status).toBe(400);
    expect(((await response.json()) as ErrorPayload).error.code).toBe(
      "WATCH_PROGRESS_VALIDATION_FAILED",
    );
    expect(await getMemoryWatchProgressRepository().getProgress(actor.userId, "ep-1")).toBeTruthy();
  });

  it("rejects an unknown or unpublished item with 404", async () => {
    const actor = await member("01712345678");

    const unknown = await removeProgressRoute(deleteRequest("?itemId=paper-missing", actor.token));
    expect(unknown.status).toBe(404);
    expect(((await unknown.json()) as ErrorPayload).error.code).toBe("WATCH_PROGRESS_ITEM_NOT_FOUND");

    await getMemoryContentRepository().createItem({
      id: "paper-draft",
      title: "Draft paper",
      abstract: "Abstract",
      summaryBn: "সারসংক্ষেপ",
      sourceLanguage: "en",
      tags: [],
      status: "draft",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });

    const draft = await removeProgressRoute(deleteRequest("?itemId=paper-draft", actor.token));
    expect(draft.status).toBe(404);
    expect(((await draft.json()) as ErrorPayload).error.code).toBe("WATCH_PROGRESS_ITEM_NOT_FOUND");
  });

  it("is idempotent — a repeat delete removes nothing", async () => {
    const actor = await member("01712345678");
    await publishedPaper("paper-1");
    await getMemoryEpisodeRepository().saveEpisode(episode({ id: "ep-1" }));
    await seedProgress(actor.userId, "ep-1");

    expect(
      ((await (await removeProgressRoute(deleteRequest("?itemId=paper-1", actor.token))).json()) as {
        removed: number;
      }).removed,
    ).toBe(1);

    const repeat = await removeProgressRoute(deleteRequest("?itemId=paper-1", actor.token));

    expect(repeat.status).toBe(200);
    expect(((await repeat.json()) as { removed: number }).removed).toBe(0);
  });

  it("lists the episode ids linked to one research item, empty for an unknown item", async () => {
    await getMemoryEpisodeRepository().saveEpisode(episode({ id: "ep-1" }));
    await getMemoryEpisodeRepository().saveEpisode(episode({ id: "ep-2" }));
    await getMemoryEpisodeRepository().saveEpisode(episode({ id: "ep-9", researchItemId: "paper-9" }));

    expect(await listEpisodeIdsByResearchItemId("paper-1")).toEqual(["ep-1", "ep-2"]);
    expect(await listEpisodeIdsByResearchItemId("paper-none")).toEqual([]);
  });
});

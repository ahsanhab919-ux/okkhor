import { Buffer } from "node:buffer";

import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST as eventsRoute } from "@/app/api/analytics/events/route";
import { countEventsByName } from "@/src/modules/analytics/application/analytics-service";
import { resetAnalyticsStoreForTesting } from "@/src/modules/analytics/infrastructure/analytics-store";
import type { Episode } from "@/src/modules/episodes/domain/episode-types";
import { getEpisodeRepository } from "@/src/modules/episodes/infrastructure/episode-repository";
import { resetEpisodeStoreForTesting } from "@/src/modules/episodes/infrastructure/episode-store";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { resetMembershipStoreForTesting } from "@/src/modules/membership/infrastructure/membership-store";

const EVENTS = "http://localhost/api/analytics/events";
const FULL_WINDOW = { since: "2000-01-01T00:00:00.000Z", until: "2100-01-01T00:00:00.000Z" };

const PROPERTIES = {
  lane: "hls",
  startupMs: 1200,
  playedSeconds: 300,
  deliveredBytes: 2048,
  rebufferCount: 1,
  rebufferSeconds: 2,
  renditionHeight: 720,
  renditionSwitches: 1,
  failures: 0,
  completed: true,
};

function episode(overrides: Partial<Episode> = {}): Episode {
  const now = "2026-01-01T00:00:00.000Z";

  return {
    id: "ep-1",
    researchItemId: "paper-1",
    title: "Title",
    narrationLanguage: "en",
    accessLevel: "free",
    videoProvider: "stream",
    videoReference: "uid-1",
    durationSeconds: 300,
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

function eventRequest(body: unknown) {
  return new NextRequest(EVENTS, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function okResponse() {
  return new Response(JSON.stringify({ success: true }), { status: 200 });
}

function configureSink() {
  vi.stubEnv("QOE_K2_STREAM_ID", "stream-1");
  vi.stubEnv("QOE_K2_SUBSCRIPTION_ID", "sub-1");
  vi.stubEnv("QOE_K2_API_TOKEN", "token-1");
}

function producedRecord(fetchMock: { mock: { calls: unknown[][] } }) {
  const call = (fetchMock.mock.calls[0] ?? []) as [string, { body?: string }?];
  const body = JSON.parse(call[1]?.body ?? "{}") as { records: { content: string }[] };
  return JSON.parse(
    Buffer.from(body.records[0]?.content ?? "", "base64").toString("utf8"),
  ) as Record<string, unknown>;
}

describe("qoe_summary over the analytics events route", () => {
  beforeEach(() => {
    resetAnalyticsStoreForTesting();
    resetEpisodeStoreForTesting();
    resetAuthStoreForTesting();
    resetMembershipStoreForTesting();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("stamps expectedLane from the episode provider and produces to K2 with 202", async () => {
    await getEpisodeRepository().saveEpisode(episode({ videoProvider: "stream" }));
    configureSink();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(okResponse());

    const response = await eventsRoute(
      eventRequest({ name: "qoe_summary", sessionId: "sess-1", episodeId: "ep-1", properties: PROPERTIES }),
    );

    expect(response.status).toBe(202);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const record = producedRecord(fetchMock);
    expect(record.expectedLane).toBe("stream");
    expect(record.laneMismatch).toBe(true); // the client reported "hls", the episode is on "stream"
    // It never touches the Postgres event log.
    await expect(countEventsByName(FULL_WINDOW)).resolves.toEqual([]);
  });

  it("still writes a non-QoE event straight to Postgres", async () => {
    const response = await eventsRoute(
      eventRequest({ name: "playback_start", sessionId: "sess-2", episodeId: "ep-1" }),
    );

    expect(response.status).toBe(202);
    await expect(countEventsByName(FULL_WINDOW)).resolves.toEqual([{ name: "playback_start", count: 1 }]);
  });
});

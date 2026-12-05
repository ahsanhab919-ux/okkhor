import {
  countDistinctSessions,
  countEventsByName,
  recordEvent,
} from "@/src/modules/analytics/application/analytics-service";
import { ANALYTICS_EVENT_NAMES } from "@/src/modules/analytics/domain/analytics-types";
import { resetAnalyticsStoreForTesting } from "@/src/modules/analytics/infrastructure/analytics-store";

const FULL_WINDOW = { since: "2000-01-01T00:00:00.000Z", until: "2100-01-01T00:00:00.000Z" };

describe("analytics service", () => {
  beforeEach(() => {
    resetAnalyticsStoreForTesting();
  });

  it("records an event with a generated id, empty properties, and a timestamp", async () => {
    const event = await recordEvent({ name: "playback_start", sessionId: "sess-1", episodeId: "ep-1" });

    expect(event.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(event.name).toBe("playback_start");
    expect(event.userId).toBeNull();
    expect(event.episodeId).toBe("ep-1");
    expect(event.properties).toEqual({});
    expect(Number.isNaN(Date.parse(event.occurredAt))).toBe(false);
  });

  it("attributes the event to the actor id when one is passed", async () => {
    const event = await recordEvent({ name: "checkout_success", sessionId: "sess-1" }, "member-1");

    expect(event.userId).toBe("member-1");
  });

  it("counts events by name, ordered by count descending then name", async () => {
    await recordEvent({ name: "playback_start", sessionId: "s1" });
    await recordEvent({ name: "playback_start", sessionId: "s2" });
    await recordEvent({ name: "rebuffer", sessionId: "s1" });

    await expect(countEventsByName(FULL_WINDOW)).resolves.toEqual([
      { name: "playback_start", count: 2 },
      { name: "rebuffer", count: 1 },
    ]);
  });

  it("counts distinct sessions, collapsing repeated events from one viewer", async () => {
    await recordEvent({ name: "playback_start", sessionId: "s1" });
    await recordEvent({ name: "rebuffer", sessionId: "s1" });
    await recordEvent({ name: "playback_start", sessionId: "s2" });

    await expect(countDistinctSessions(FULL_WINDOW)).resolves.toBe(2);
  });

  it("excludes events outside the window", async () => {
    await recordEvent({ name: "playback_start", sessionId: "s1", occurredAt: "2020-01-01T00:00:00.000Z" });
    await recordEvent({ name: "playback_start", sessionId: "s2", occurredAt: "2026-06-01T00:00:00.000Z" });

    await expect(
      countEventsByName({ since: "2025-01-01T00:00:00.000Z", until: "2027-01-01T00:00:00.000Z" }),
    ).resolves.toEqual([{ name: "playback_start", count: 1 }]);
  });

  it("rejects an event name outside the launch taxonomy", async () => {
    await expect(recordEvent({ name: "made_up" as never, sessionId: "s1" })).rejects.toMatchObject({
      code: "ANALYTICS_VALIDATION_FAILED",
    });
  });

  it("covers the full thirteen-event launch taxonomy", () => {
    expect(ANALYTICS_EVENT_NAMES).toHaveLength(13);
  });
});

import {
  assertClientSubmittableEvent,
  countDistinctSessions,
  countEventsByName,
  recordEvent,
} from "@/src/modules/analytics/application/analytics-service";
import {
  ANALYTICS_EVENT_NAMES,
  SERVER_OWNED_ANALYTICS_EVENTS,
  isServerOwnedAnalyticsEvent,
} from "@/src/modules/analytics/domain/analytics-types";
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

  it("covers the full fourteen-name launch taxonomy", () => {
    expect(ANALYTICS_EVENT_NAMES).toHaveLength(14);
  });
});

describe("client-submittable event guard (M12)", () => {
  it.each(SERVER_OWNED_ANALYTICS_EVENTS as readonly string[])(
    "rejects the server-owned event %s with a 403",
    (name) => {
      expect(() => assertClientSubmittableEvent({ name, sessionId: "s1" })).toThrowError(
        expect.objectContaining({ code: "ANALYTICS_EVENT_FORBIDDEN", status: 403 }),
      );
    },
  );

  it("allows a browser-authored playback event", () => {
    expect(() => assertClientSubmittableEvent({ name: "playback_start", sessionId: "s1" })).not.toThrow();
    expect(() => assertClientSubmittableEvent({ name: "qoe_summary", sessionId: "s1" })).not.toThrow();
  });

  it("leaves a malformed body for the schema so it still reports the 400", () => {
    expect(() => assertClientSubmittableEvent({ sessionId: "s1" })).not.toThrow();
    expect(() => assertClientSubmittableEvent(null)).not.toThrow();
    expect(() => assertClientSubmittableEvent("not an object")).not.toThrow();
  });

  it("flags exactly the server-owned names", () => {
    for (const name of SERVER_OWNED_ANALYTICS_EVENTS) {
      expect(isServerOwnedAnalyticsEvent(name)).toBe(true);
    }

    expect(isServerOwnedAnalyticsEvent("checkout_start")).toBe(true);
    expect(isServerOwnedAnalyticsEvent("playback_start")).toBe(false);
    expect(isServerOwnedAnalyticsEvent("sample_start")).toBe(false);
  });

  it("keeps the server-owned set inside the launch taxonomy", () => {
    for (const name of SERVER_OWNED_ANALYTICS_EVENTS) {
      expect(ANALYTICS_EVENT_NAMES).toContain(name);
    }
  });
});

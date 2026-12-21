import { describe, expect, it } from "vitest";

import { parseCreateCalendarEventInput } from "@/src/modules/operational-calendar/application/calendar-service";
import { MIN_LEAD_TIME_HOURS } from "@/src/modules/operational-calendar/domain/calendar-config";
import {
  isIanaTimeZone,
  resolveLeadTimeHours,
  resolveReadiness,
  resolveReadinessStart,
} from "@/src/modules/operational-calendar/domain/calendar-readiness";
import type { CalendarEvent, CalendarImpact } from "@/src/modules/operational-calendar/domain/calendar-types";

function makeEvent(overrides: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    id: "evt-1",
    name: "Eid-ul-Fitr 2027",
    windowStart: "2027-03-19T00:00:00.000Z",
    windowEnd: "2027-03-21T00:00:00.000Z",
    timezone: "Asia/Dhaka",
    region: "BD",
    recurrence: "annual",
    recurrenceRule: "per-year lunar date",
    confidence: "high",
    expectedImpact: "high",
    criticalPaths: ["auth", "playback"],
    owner: "Engineering Lead",
    ...overrides,
  };
}

const baseCreate = {
  name: "Eid-ul-Fitr 2027",
  windowStart: "2027-03-19T00:00:00.000Z",
  windowEnd: "2027-03-21T00:00:00.000Z",
  timezone: "Asia/Dhaka",
  region: "BD",
  recurrence: "annual",
  confidence: "high",
  expectedImpact: "high",
  owner: "Engineering Lead",
};

describe("lead time (operational-calendar.md §4)", () => {
  it("scales the lead time with expected impact", () => {
    expect(resolveLeadTimeHours("high")).toBe(72);
    expect(resolveLeadTimeHours("medium")).toBe(48);
    expect(resolveLeadTimeHours("low")).toBe(24);
  });

  it("never returns less than the 24-hour floor", () => {
    for (const impact of ["low", "medium", "high"] as CalendarImpact[]) {
      expect(resolveLeadTimeHours(impact)).toBeGreaterThanOrEqual(MIN_LEAD_TIME_HOURS);
    }
  });

  it("resolves readinessStart as windowStart minus the lead time", () => {
    expect(resolveReadinessStart(makeEvent({ expectedImpact: "high" }))).toBe("2027-03-16T00:00:00.000Z");
    expect(resolveReadinessStart(makeEvent({ expectedImpact: "medium" }))).toBe("2027-03-17T00:00:00.000Z");
    expect(resolveReadinessStart(makeEvent({ expectedImpact: "low" }))).toBe("2027-03-18T00:00:00.000Z");
  });
});

describe("readiness state machine (operational-calendar.md §4)", () => {
  it("is scheduled just before the readiness window opens", () => {
    expect(resolveReadiness(makeEvent(), new Date("2027-03-15T23:59:59.000Z")).state).toBe("scheduled");
  });

  it("opens at readinessStart", () => {
    expect(resolveReadiness(makeEvent(), new Date("2027-03-16T00:00:00.000Z")).state).toBe("open");
  });

  it("is in_window inside the demand window", () => {
    expect(resolveReadiness(makeEvent(), new Date("2027-03-20T00:00:00.000Z")).state).toBe("in_window");
  });

  it("closes once the window has passed", () => {
    expect(resolveReadiness(makeEvent(), new Date("2027-03-22T00:00:00.000Z")).state).toBe("closed");
  });

  it("only watches a below-threshold-confidence event", () => {
    const event = makeEvent({ confidence: "low" });

    expect(resolveReadiness(event, new Date("2027-03-16T00:00:00.000Z")).state).toBe("watching");
  });

  it("treats an ad-hoc event past its expiry as expired", () => {
    const event = makeEvent({ recurrence: "none", expiresAt: "2027-03-15T00:00:00.000Z" });

    expect(resolveReadiness(event, new Date("2027-03-16T00:00:00.000Z")).state).toBe("expired");
  });

  it("falls back to the 24-hour lead time floor when expectedImpact is legacy free text", () => {
    const legacyEvent = makeEvent({
      expectedImpact: "Elevated startup latency on HLS for BD viewers" as CalendarEvent["expectedImpact"],
    });

    const readiness = resolveReadiness(legacyEvent, new Date("2027-03-18T00:00:00.000Z"));
    expect(readiness.leadTimeHours).toBe(24);
    expect(readiness.readinessStart).toBe("2027-03-18T00:00:00.000Z");
  });
});

describe("timezone handling (operational-calendar.md §3.1)", () => {
  it("recognizes IANA timezones", () => {
    expect(isIanaTimeZone("Asia/Dhaka")).toBe(true);
    expect(isIanaTimeZone("UTC")).toBe(true);
  });

  it("rejects a string that is not a timezone", () => {
    expect(isIanaTimeZone("Not/AZone")).toBe(false);
    expect(isIanaTimeZone("")).toBe(false);
  });

  it("resolves the same absolute instant the same regardless of the declared timezone", () => {
    const dhaka = makeEvent({ timezone: "Asia/Dhaka" });
    const utc = makeEvent({ timezone: "UTC" });
    const now = new Date("2027-03-20T00:00:00.000Z");

    expect(resolveReadiness(dhaka, now)).toMatchObject(resolveReadiness(utc, now));
  });
});

describe("create-event schema (operational-calendar.md §3, §3.1)", () => {
  it("requires a recurrence rule for a recurring event", () => {
    expect(() => parseCreateCalendarEventInput(baseCreate)).toThrow();

    expect(
      parseCreateCalendarEventInput({ ...baseCreate, recurrenceRule: "per-year lunar date" }).recurrenceRule,
    ).toBe("per-year lunar date");
  });

  it("requires an expiry for an ad-hoc event", () => {
    expect(() => parseCreateCalendarEventInput({ ...baseCreate, recurrence: "none" })).toThrow();

    expect(
      parseCreateCalendarEventInput({ ...baseCreate, recurrence: "none", expiresAt: "2027-03-25T00:00:00.000Z" })
        .expiresAt,
    ).toBe("2027-03-25T00:00:00.000Z");
  });

  it("rejects a window end that is not after the window start", () => {
    expect(() =>
      parseCreateCalendarEventInput({ ...baseCreate, recurrenceRule: "x", windowEnd: "2027-03-19T00:00:00.000Z" }),
    ).toThrow();
    expect(() =>
      parseCreateCalendarEventInput({ ...baseCreate, recurrenceRule: "x", windowEnd: "2027-03-18T00:00:00.000Z" }),
    ).toThrow();
  });

  it("defaults criticalPaths to an empty list and rejects an unknown timezone", () => {
    expect(
      parseCreateCalendarEventInput({ ...baseCreate, recurrenceRule: "x" }).criticalPaths,
    ).toEqual([]);
    expect(() =>
      parseCreateCalendarEventInput({ ...baseCreate, recurrenceRule: "x", timezone: "Not/AZone" }),
    ).toThrow();
  });
});

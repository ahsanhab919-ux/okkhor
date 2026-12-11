import { describe, expect, it } from "vitest";

import {
  applyRecordToBucket,
  emptyRollupBucket,
  hourBucketStart,
  minuteBucketStart,
} from "@/src/modules/analytics/application/qoe-rollup";
import type { QoeSessionRecord } from "@/src/modules/analytics/domain/qoe-types";

const RECORD: QoeSessionRecord = {
  id: "sess-1",
  sessionId: "sess-1",
  userId: null,
  episodeId: "ep-1",
  lane: "hls",
  expectedLane: "hls",
  laneMismatch: false,
  startupMs: 1200,
  playedSeconds: 300,
  deliveredBytes: 2048,
  rebufferCount: 2,
  rebufferSeconds: 3.5,
  renditionHeight: 720,
  renditionSwitches: 1,
  failures: 0,
  completed: true,
  occurredAt: "2026-12-11T10:37:42.000Z",
};

describe("the bucket start", () => {
  it("truncates an instant to the minute", () => {
    expect(minuteBucketStart("2026-12-11T10:37:42.789Z")).toBe("2026-12-11T10:37:00.000Z");
  });

  it("truncates an instant to the hour", () => {
    expect(hourBucketStart("2026-12-11T10:37:42.789Z")).toBe("2026-12-11T10:00:00.000Z");
  });
});

describe("emptyRollupBucket", () => {
  it("starts every counter at zero", () => {
    expect(emptyRollupBucket("2026-12-11T10:37:00.000Z", "stream", null)).toEqual({
      bucketStart: "2026-12-11T10:37:00.000Z",
      lane: "stream",
      episodeId: null,
      sessions: 0,
      deliveredSeconds: 0,
      deliveredBytes: 0,
      rebufferCount: 0,
      rebufferSeconds: 0,
      failures: 0,
      completions: 0,
      mismatches: 0,
    });
  });
});

describe("applyRecordToBucket", () => {
  it("sums the delivered volume and tallies the quality events", () => {
    const bucket = applyRecordToBucket(
      emptyRollupBucket("2026-12-11T10:37:00.000Z", "hls", "ep-1"),
      RECORD,
    );

    expect(bucket.sessions).toBe(1);
    expect(bucket.deliveredSeconds).toBe(300);
    expect(bucket.deliveredBytes).toBe(2048);
    expect(bucket.rebufferCount).toBe(2);
    expect(bucket.rebufferSeconds).toBe(3.5);
    expect(bucket.completions).toBe(1);
    expect(bucket.mismatches).toBe(0);
  });

  it("is additive across two sessions and does not mutate the input", () => {
    const first = emptyRollupBucket("2026-12-11T10:37:00.000Z", "hls", "ep-1");
    const once = applyRecordToBucket(first, RECORD);
    const twice = applyRecordToBucket(once, {
      ...RECORD,
      id: "sess-2",
      laneMismatch: true,
      completed: false,
    });

    expect(first.sessions).toBe(0);
    expect(twice.sessions).toBe(2);
    expect(twice.deliveredSeconds).toBe(600);
    expect(twice.completions).toBe(1);
    expect(twice.mismatches).toBe(1);
  });
});

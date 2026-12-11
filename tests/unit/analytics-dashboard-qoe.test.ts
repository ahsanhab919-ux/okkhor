import { beforeEach, describe, expect, it } from "vitest";

import { buildQoeMetrics } from "@/src/modules/analytics/application/analytics-dashboard";
import {
  applyRecordToBucket,
  emptyRollupBucket,
} from "@/src/modules/analytics/application/qoe-rollup";
import type { QoeSessionRecord } from "@/src/modules/analytics/domain/qoe-types";
import {
  getQoeRollupRepository,
  resetQoeRollupStoreForTesting,
} from "@/src/modules/analytics/infrastructure/qoe-rollup-repository";

const WINDOW = { since: "2000-01-01T00:00:00.000Z", until: "2100-01-01T00:00:00.000Z" };
const BUCKET_START = "2026-12-11T10:00:00.000Z";

function record(overrides: Partial<QoeSessionRecord> = {}): QoeSessionRecord {
  return {
    id: "sess-1",
    sessionId: "sess-1",
    userId: "member-1",
    episodeId: "ep-1",
    lane: "hls",
    expectedLane: "hls",
    laneMismatch: false,
    startupMs: 100,
    playedSeconds: 300,
    deliveredBytes: 2_000_000_000,
    rebufferCount: 1,
    rebufferSeconds: 2,
    renditionHeight: 720,
    renditionSwitches: 1,
    failures: 0,
    completed: true,
    occurredAt: BUCKET_START,
    ...overrides,
  };
}

async function seed(value: QoeSessionRecord) {
  const repository = getQoeRollupRepository();
  await repository.upsertSession(value);
  await repository.incrementRollups([
    {
      granularity: "hour",
      bucket: applyRecordToBucket(
        emptyRollupBucket(BUCKET_START, value.lane, value.episodeId),
        value,
      ),
    },
    {
      granularity: "hour",
      bucket: applyRecordToBucket(emptyRollupBucket(BUCKET_START, value.lane, null), value),
    },
  ]);
}

describe("buildQoeMetrics", () => {
  beforeEach(() => {
    resetQoeRollupStoreForTesting();
  });

  it("reports both lanes, zeroed, when there is no telemetry", async () => {
    const metrics = await buildQoeMetrics(WINDOW);

    expect(metrics.hasData).toBe(false);
    expect(metrics.lanes.map((lane) => lane.lane)).toEqual(["hls", "stream"]);
    expect(metrics.lanes[0]).toMatchObject({
      sessions: 0,
      deliveredMinutes: 0,
      startupP95Ms: 0,
      completionRate: 0,
      deliveredHourUsd: 0,
    });
  });

  it("reports per-lane delivered minutes, rates, and startup percentiles", async () => {
    await seed(record({ id: "s1", startupMs: 100 }));
    await seed(record({ id: "s2", startupMs: 200 }));
    await seed(record({ id: "s3", startupMs: 300 }));
    await seed(record({ id: "s4", startupMs: 400, completed: false }));

    const metrics = await buildQoeMetrics(WINDOW);
    const hls = metrics.lanes.find((lane) => lane.lane === "hls");

    expect(metrics.hasData).toBe(true);
    expect(hls?.sessions).toBe(4);
    expect(hls?.deliveredMinutes).toBe(20);
    expect(hls?.startupP50Ms).toBe(200);
    expect(hls?.startupP95Ms).toBe(400);
    expect(hls?.completionRate).toBeCloseTo(0.75, 10);
  });

  it("lists the per-episode drill-down, most-delivered first", async () => {
    await seed(record({ id: "s1" }));
    await seed(record({ id: "s2", episodeId: "ep-2", playedSeconds: 600 }));

    const metrics = await buildQoeMetrics(WINDOW);

    expect(metrics.episodes.map((row) => row.episodeId)).toEqual(["ep-2", "ep-1"]);
  });
});

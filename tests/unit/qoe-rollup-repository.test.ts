import { beforeEach, describe, expect, it } from "vitest";

import {
  applyRecordToBucket,
  emptyRollupBucket,
  hourBucketStart,
} from "@/src/modules/analytics/application/qoe-rollup";
import type { QoeSessionRecord } from "@/src/modules/analytics/domain/qoe-types";
import {
  getQoeRollupRepository,
  resetQoeRollupStoreForTesting,
  type QoeRollupWrite,
} from "@/src/modules/analytics/infrastructure/qoe-rollup-repository";

const WINDOW = { since: "2000-01-01T00:00:00.000Z", until: "2100-01-01T00:00:00.000Z" };

function record(overrides: Partial<QoeSessionRecord> = {}): QoeSessionRecord {
  return {
    id: "sess-1",
    sessionId: "sess-1",
    userId: "member-1",
    episodeId: "ep-1",
    lane: "hls",
    expectedLane: "hls",
    laneMismatch: false,
    startupMs: 1200,
    playedSeconds: 300,
    deliveredBytes: 2048,
    rebufferCount: 1,
    rebufferSeconds: 2,
    renditionHeight: 720,
    renditionSwitches: 1,
    failures: 0,
    completed: true,
    occurredAt: "2026-12-11T10:37:42.000Z",
    ...overrides,
  };
}

/** The hourly deltas one session contributes: its own episode and the platform rollup. */
function hourWrites(value: QoeSessionRecord): QoeRollupWrite[] {
  const start = hourBucketStart(value.occurredAt);

  return [
    {
      granularity: "hour",
      bucket: applyRecordToBucket(emptyRollupBucket(start, value.lane, value.episodeId), value),
    },
    {
      granularity: "hour",
      bucket: applyRecordToBucket(emptyRollupBucket(start, value.lane, null), value),
    },
  ];
}

describe("the QoE rollup repository", () => {
  beforeEach(() => {
    resetQoeRollupStoreForTesting();
  });

  it("inserts a session once and reports a replay", async () => {
    const repository = getQoeRollupRepository();

    expect(await repository.upsertSession(record())).toBe(true);
    expect(await repository.upsertSession(record())).toBe(false);
  });

  it("folds sessions into the platform rollup and the per-episode rollup", async () => {
    const repository = getQoeRollupRepository();
    const first = record();
    await repository.upsertSession(first);
    await repository.incrementRollups(hourWrites(first));

    const second = record({ id: "sess-2", completed: false, laneMismatch: true });
    await repository.upsertSession(second);
    await repository.incrementRollups(hourWrites(second));

    const summary = await repository.qoeSummary(WINDOW);

    expect(summary.platform).toHaveLength(1);
    expect(summary.platform[0]).toMatchObject({
      lane: "hls",
      episodeId: null,
      sessions: 2,
      deliveredSeconds: 600,
      deliveredBytes: 4096,
      completions: 1,
      mismatches: 1,
    });
    expect(summary.sessions).toHaveLength(2);

    expect(await repository.perEpisodeQoe(WINDOW)).toEqual([
      {
        episodeId: "ep-1",
        sessions: 2,
        deliveredSeconds: 600,
        deliveredBytes: 4096,
        rebufferCount: 2,
        rebufferSeconds: 4,
        failures: 0,
        completions: 1,
        mismatches: 1,
      },
    ]);
  });

  it("narrows the summary to one lane", async () => {
    const repository = getQoeRollupRepository();
    const hls = record();
    await repository.upsertSession(hls);
    await repository.incrementRollups(hourWrites(hls));

    const stream = record({ id: "sess-2", lane: "stream" });
    await repository.upsertSession(stream);
    await repository.incrementRollups(hourWrites(stream));

    const summary = await repository.qoeSummary(WINDOW, "stream");

    expect(summary.platform).toHaveLength(1);
    expect(summary.platform[0]?.lane).toBe("stream");
    expect(summary.sessions).toHaveLength(1);
  });
});

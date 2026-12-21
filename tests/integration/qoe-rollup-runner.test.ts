import { beforeEach, describe, expect, it } from "vitest";

import { runQoeRollup } from "@/app/scheduler/qoe-rollup-runner";
import type { QoeSessionRecord } from "@/src/modules/analytics/domain/qoe-types";
import type { QoeConsumer } from "@/src/modules/analytics/infrastructure/qoe-k2-consumer";
import {
  getQoeRollupRepository,
  resetQoeRollupStoreForTesting,
  type QoeRollupRepository,
} from "@/src/modules/analytics/infrastructure/qoe-rollup-repository";

const WINDOW = { since: "2000-01-01T00:00:00.000Z", until: "2100-01-01T00:00:00.000Z" };

const RECORD: QoeSessionRecord = {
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
};

/** A consumer that replays a fixed list of batches, recording what the runner settles. */
function fakeConsumer(batches: { batchId: string; records: QoeSessionRecord[] }[]) {
  const acked: string[] = [];
  const nacked: string[] = [];
  let index = 0;

  const consumer: QoeConsumer = {
    async consume() {
      const batch = batches[index];
      index += 1;

      return batch ? { batchId: batch.batchId, records: batch.records } : { batchId: null, records: [] };
    },
    async ack(batchId) {
      acked.push(batchId);
    },
    async nack(batchId) {
      nacked.push(batchId);
    },
  };

  return { consumer, acked, nacked };
}

describe("runQoeRollup", () => {
  beforeEach(() => {
    resetQoeRollupStoreForTesting();
  });

  it("materializes one batch into the rollups and acks it", async () => {
    const { consumer, acked } = fakeConsumer([{ batchId: "b1", records: [RECORD] }]);

    expect(await runQoeRollup({ consumer })).toBe(1);
    expect(acked).toEqual(["b1"]);

    const summary = await getQoeRollupRepository().qoeSummary(WINDOW);
    expect(summary.platform[0]?.sessions).toBe(1);
    expect(summary.platform[0]?.deliveredSeconds).toBe(300);
  });

  it("does not double-count a replayed batch", async () => {
    const { consumer, acked } = fakeConsumer([
      { batchId: "b1", records: [RECORD] },
      { batchId: "b2", records: [RECORD] },
    ]);

    expect(await runQoeRollup({ consumer })).toBe(1);
    expect(await runQoeRollup({ consumer })).toBe(0);
    expect(acked).toEqual(["b1", "b2"]);

    const summary = await getQoeRollupRepository().qoeSummary(WINDOW);
    expect(summary.platform[0]?.sessions).toBe(1);
    expect(summary.platform[0]?.deliveredSeconds).toBe(300);
  });

  it("nacks a batch whose materialization fails", async () => {
    const { consumer, acked, nacked } = fakeConsumer([{ batchId: "b1", records: [RECORD] }]);
    const failing: QoeRollupRepository = {
      async upsertSession() {
        throw new Error("db down");
      },
      async incrementRollups() {},
      async qoeSummary() {
        return { platform: [], sessions: [] };
      },
      async perEpisodeQoe() {
        return [];
      },
    };

    await expect(runQoeRollup({ consumer, repository: failing })).rejects.toThrow(/db down/);
    expect(nacked).toEqual(["b1"]);
    expect(acked).toEqual([]);
  });

  it("stays dark when no consumer is configured", async () => {
    expect(await runQoeRollup({ consumer: null })).toBe(0);
  });

  it("skips the tick cleanly in non-production when K2 is unreachable (TypeError: fetch failed)", async () => {
    const unreachable: QoeConsumer = {
      async consume() {
        throw new TypeError("fetch failed");
      },
      async ack() {},
      async nack() {},
    };

    expect(await runQoeRollup({ consumer: unreachable })).toBe(0);
  });

  it("rethrows TypeError in production when K2 is unreachable", async () => {
    const prevEnv = process.env.NODE_ENV;
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    try {
      const unreachable: QoeConsumer = {
        async consume() {
          throw new TypeError("fetch failed");
        },
        async ack() {},
        async nack() {},
      };

      const stubRepo: QoeRollupRepository = {
        async upsertSession() {
          return false;
        },
        async incrementRollups() {},
        async qoeSummary() {
          return { platform: [], sessions: [] };
        },
        async perEpisodeQoe() {
          return [];
        },
      };

      await expect(
        runQoeRollup({ consumer: unreachable, repository: stubRepo }),
      ).rejects.toThrow(/fetch failed/);
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = prevEnv;
    }
  });
});

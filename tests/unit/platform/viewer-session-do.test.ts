// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import {
  ViewerSessionDO,
  type ActiveStreamRow,
  type ViewerSessionState,
} from "@/workers/media-edge/src/viewer-session-do";

/** Minimal in-memory SQLite stub exercising ViewerSessionDO's exact SQL queries. */
function makeFakeState(): ViewerSessionState {
  const rows = new Map<string, ActiveStreamRow>();
  return {
    blockConcurrencyWhile: async (cb) => cb(),
    storage: {
      setAlarm: vi.fn(async () => {}),
      sql: {
        exec<T = Record<string, unknown>>(query: string, ...bindings: unknown[]) {
          const q = query.trim().toUpperCase();
          if (q.startsWith("CREATE TABLE")) {
            return { toArray: () => [] as T[] };
          }
          if (q.startsWith("DELETE FROM ACTIVE_STREAMS WHERE LAST_SEEN_MS <")) {
            const cutoff = Number(bindings[0]);
            for (const [k, v] of rows.entries()) {
              if (v.last_seen_ms < cutoff) rows.delete(k);
            }
            return { toArray: () => [] as T[] };
          }
          if (q.startsWith("DELETE FROM ACTIVE_STREAMS WHERE DEVICE_ID =")) {
            rows.delete(String(bindings[0]));
            return { toArray: () => [] as T[] };
          }
          if (q.startsWith("INSERT INTO ACTIVE_STREAMS")) {
            const [device_id, episode_id, last_seen_ms] = bindings as [string, string, number];
            rows.set(device_id, { device_id, episode_id, last_seen_ms });
            return { toArray: () => [] as T[] };
          }
          if (q.startsWith("SELECT DEVICE_ID")) {
            const list = [...rows.values()].sort((a, b) => b.last_seen_ms - a.last_seen_ms);
            return { toArray: () => list as unknown as T[] };
          }
          throw new Error(`Unexpected SQL in test stub: ${query}`);
        },
      },
    },
  };
}

describe("ViewerSessionDO (Pillar 3 SQLite Durable Object)", () => {
  it("enforces Mobile (1 stream), Standard (2 streams), and idempotent heartbeats", async () => {
    const doInstance = new ViewerSessionDO(makeFakeState());
    const t0 = 1_000_000;

    // Mobile tier: 1 concurrent stream
    const first = await doInstance.admit({ deviceId: "phone-1", episodeId: "ep-1", maxStreams: 1, nowMs: t0 });
    expect(first).toMatchObject({ allowed: true, activeCount: 1, maxStreams: 1 });

    // Same device heartbeat / switching episode is always allowed
    const heartbeat = await doInstance.admit({ deviceId: "phone-1", episodeId: "ep-2", maxStreams: 1, nowMs: t0 + 10_000 });
    expect(heartbeat).toMatchObject({ allowed: true, activeCount: 1 });

    // Second device rejected on Mobile (1 stream limit)
    const blocked = await doInstance.admit({ deviceId: "phone-2", episodeId: "ep-1", maxStreams: 1, nowMs: t0 + 15_000 });
    expect(blocked).toMatchObject({ allowed: false, activeCount: 1, maxStreams: 1 });

    // Standard tier (2 streams) allows second device, blocks third
    const stdSecond = await doInstance.admit({ deviceId: "laptop-1", episodeId: "ep-3", maxStreams: 2, nowMs: t0 + 20_000 });
    expect(stdSecond).toMatchObject({ allowed: true, activeCount: 2, maxStreams: 2 });

    const stdThird = await doInstance.admit({ deviceId: "tv-1", episodeId: "ep-4", maxStreams: 2, nowMs: t0 + 25_000 });
    expect(stdThird).toMatchObject({ allowed: false, activeCount: 2, maxStreams: 2 });
  });

  it("evicts stale sessions past TTL and frees slots immediately on release", async () => {
    const doInstance = new ViewerSessionDO(makeFakeState());
    const t0 = 2_000_000;

    await doInstance.admit({ deviceId: "phone-1", episodeId: "ep-1", maxStreams: 1, nowMs: t0 });
    await doInstance.release("phone-1", t0 + 5_000);

    const afterRelease = await doInstance.admit({ deviceId: "phone-2", episodeId: "ep-1", maxStreams: 1, nowMs: t0 + 6_000 });
    expect(afterRelease).toMatchObject({ allowed: true, activeCount: 1 });

    // 100s later (>90s TTL), phone-2 is pruned automatically and phone-3 is admitted
    const afterExpiry = await doInstance.admit({ deviceId: "phone-3", episodeId: "ep-2", maxStreams: 1, nowMs: t0 + 110_000 });
    expect(afterExpiry).toMatchObject({ allowed: true, activeCount: 1, activeDevices: ["phone-3"] });
  });
});

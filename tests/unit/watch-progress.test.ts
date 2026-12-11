import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  DEFAULT_RESUMABLE_LIMIT,
  getWatchProgress,
  listResumableWatchProgress,
  listWatchRetentionCohorts,
  MAX_RESUMABLE_LIMIT,
  parseRecordWatchProgressInput,
  recordWatchProgress,
  summarizeWatchRange,
} from "@/src/modules/watch-progress/application/watch-progress-service";
import { WatchProgressError } from "@/src/modules/watch-progress/domain/watch-progress-errors";
import { recordWatchProgressSchema } from "@/src/modules/watch-progress/domain/watch-progress-schemas";
import type { WatchProgressActor } from "@/src/modules/watch-progress/domain/watch-progress-types";
import {
  getMemoryWatchProgressRepository,
  resetWatchProgressStoreForTesting,
} from "@/src/modules/watch-progress/infrastructure/watch-progress-store";

const member: WatchProgressActor = { id: "u-member", roles: ["learner"] };
const other: WatchProgressActor = { id: "u-other", roles: ["scholar"] };

describe("watch-progress domain rules", () => {
  it("requires a non-empty episode id and a bounded, non-negative position", () => {
    expect(
      recordWatchProgressSchema.parse({ episodeId: "  ep-1  ", positionSeconds: 12 }).episodeId,
    ).toBe("ep-1");
    expect(() => recordWatchProgressSchema.parse({ episodeId: "", positionSeconds: 1 })).toThrow();
    expect(() => recordWatchProgressSchema.parse({ episodeId: "ep-1", positionSeconds: -1 })).toThrow();
    expect(() =>
      recordWatchProgressSchema.parse({ episodeId: "ep-1", positionSeconds: 24 * 60 * 60 + 1 }),
    ).toThrow();
  });

  it("converts a schema failure into a 400 WATCH_PROGRESS_VALIDATION_FAILED", () => {
    expect(() => parseRecordWatchProgressInput({ episodeId: "", positionSeconds: 1 })).toThrow(
      WatchProgressError,
    );
    expect(() => parseRecordWatchProgressInput({ episodeId: "", positionSeconds: 1 })).toThrow(
      expect.objectContaining({ code: "WATCH_PROGRESS_VALIDATION_FAILED", status: 400 }),
    );
  });
});

describe("watch-progress service", () => {
  beforeEach(() => {
    resetWatchProgressStoreForTesting();
  });

  it("records progress idempotently on (userId, episodeId), rounding the position", async () => {
    const first = await recordWatchProgress(member, { episodeId: "ep-1", positionSeconds: 30.4 });

    expect(first.positionSeconds).toBe(30);

    const second = await recordWatchProgress(member, { episodeId: "ep-1", positionSeconds: 90 });

    expect(second.positionSeconds).toBe(90);
    expect(await getWatchProgress(member, "ep-1")).toEqual(second);
  });

  it("keeps completion sticky across a later partial write", async () => {
    await recordWatchProgress(member, { episodeId: "ep-1", positionSeconds: 600, completed: true });
    const done = await getWatchProgress(member, "ep-1");

    expect(done?.completedAt).toBeTruthy();

    const later = await recordWatchProgress(member, { episodeId: "ep-1", positionSeconds: 620 });

    expect(later.completedAt).toBe(done?.completedAt);
  });

  it("scopes progress to the acting member", async () => {
    await recordWatchProgress(member, { episodeId: "ep-1", positionSeconds: 10 });

    expect(await getWatchProgress(other, "ep-1")).toBeUndefined();
  });

  it("lists unfinished titles newest-first and drops completed ones", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });

    try {
      vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
      await recordWatchProgress(member, { episodeId: "ep-a", positionSeconds: 10 });
      vi.setSystemTime(new Date("2026-01-02T00:00:00.000Z"));
      await recordWatchProgress(member, { episodeId: "ep-b", positionSeconds: 10 });
      vi.setSystemTime(new Date("2026-01-03T00:00:00.000Z"));
      await recordWatchProgress(member, { episodeId: "ep-c", positionSeconds: 10, completed: true });

      const resumable = await listResumableWatchProgress(member);

      expect(resumable.map((record) => record.episodeId)).toEqual(["ep-b", "ep-a"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("defaults the resumable list to the page size", async () => {
    for (let index = 0; index < DEFAULT_RESUMABLE_LIMIT + 5; index += 1) {
      await recordWatchProgress(member, { episodeId: `ep-${index}`, positionSeconds: 1 });
    }

    expect(await listResumableWatchProgress(member)).toHaveLength(DEFAULT_RESUMABLE_LIMIT);
  });

  it("caps an oversized resumable request at the maximum page size", async () => {
    for (let index = 0; index < MAX_RESUMABLE_LIMIT + 5; index += 1) {
      await recordWatchProgress(member, { episodeId: `ep-${index}`, positionSeconds: 1 });
    }

    expect(await listResumableWatchProgress(member, { limit: 999 })).toHaveLength(
      MAX_RESUMABLE_LIMIT,
    );
  });

  it("rolls a window up into totals, buckets and distinct members", async () => {
    const repository = getMemoryWatchProgressRepository();

    await repository.saveProgress({
      userId: "u-1",
      episodeId: "ep-1",
      positionSeconds: 3600,
      updatedAt: "2026-01-05T10:00:00.000Z",
    });
    await repository.saveProgress({
      userId: "u-1",
      episodeId: "ep-2",
      positionSeconds: 1800,
      completedAt: "2026-01-05T11:00:00.000Z",
      updatedAt: "2026-01-05T11:00:00.000Z",
    });
    await repository.saveProgress({
      userId: "u-2",
      episodeId: "ep-3",
      positionSeconds: 600,
      updatedAt: "2026-01-06T09:00:00.000Z",
    });
    // Outside the window — excluded from every total.
    await repository.saveProgress({
      userId: "u-3",
      episodeId: "ep-4",
      positionSeconds: 60,
      updatedAt: "2025-12-01T09:00:00.000Z",
    });

    const summary = await summarizeWatchRange({ since: "2026-01-01T00:00:00.000Z", bucket: "day" });

    expect(summary.watchSeconds).toBe(3600 + 1800 + 600);
    expect(summary.totalRecords).toBe(3);
    expect(summary.completedRecords).toBe(1);
    expect(summary.activeUsers).toBe(2);
    expect(summary.series.map((point) => point.bucket)).toEqual([
      "2026-01-05T00:00:00.000Z",
      "2026-01-06T00:00:00.000Z",
    ]);
    expect(summary.series[0]).toEqual({
      bucket: "2026-01-05T00:00:00.000Z",
      records: 2,
      completions: 1,
    });
  });

  it("derives weekly return-rate cohorts from each member's first watch week", async () => {
    const repository = getMemoryWatchProgressRepository();

    // Two members first seen in the week of Mon 2026-01-05; one returns the following week.
    await repository.saveProgress({
      userId: "u-1",
      episodeId: "ep-1",
      positionSeconds: 10,
      updatedAt: "2026-01-05T09:00:00.000Z",
    });
    await repository.saveProgress({
      userId: "u-2",
      episodeId: "ep-2",
      positionSeconds: 10,
      updatedAt: "2026-01-06T09:00:00.000Z",
    });
    await repository.saveProgress({
      userId: "u-1",
      episodeId: "ep-3",
      positionSeconds: 10,
      updatedAt: "2026-01-13T09:00:00.000Z",
    });

    const cohorts = await listWatchRetentionCohorts({ limit: 5 });

    expect(cohorts).toHaveLength(1);
    expect(cohorts[0].weekStart).toBe("2026-01-05T00:00:00.000Z");
    expect(cohorts[0].users).toBe(2);
    expect(cohorts[0].retention).toEqual([100, 50, 0, 0]);
  });
});

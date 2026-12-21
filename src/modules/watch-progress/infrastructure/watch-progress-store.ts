import type {
  WatchBucketUnit,
  WatchProgressRecord,
  WatchProgressRepository,
  WatchProgressStore,
  WatchRetentionCohort,
} from "@/src/modules/watch-progress/domain/watch-progress-types";

declare global {
  var __okkhorWatchProgressStore: WatchProgressStore | undefined;
  var __okkhorMemoryWatchProgressRepository: WatchProgressRepository | undefined;
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

function storeKey(userId: string, episodeId: string) {
  return `${userId}:${episodeId}`;
}

function createStore(): WatchProgressStore {
  return {
    progress: new Map(),
  };
}

/** The Monday 00:00 UTC instant of the week an instant falls in, matching Postgres `date_trunc`. */
function startOfWeekIso(iso: string): string {
  const date = new Date(iso);
  const sinceMonday = (date.getUTCDay() + 6) % 7;
  const monday = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - sinceMonday),
  );

  return monday.toISOString();
}

function addWeeksIso(iso: string, weeks: number): string {
  return new Date(Date.parse(iso) + weeks * WEEK_MS).toISOString();
}

function bucketIso(iso: string, unit: WatchBucketUnit): string {
  const date = new Date(iso);

  if (unit === "month") {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)).toISOString();
  }

  if (unit === "week") {
    return startOfWeekIso(iso);
  }

  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())).toISOString();
}

function createMemoryWatchProgressRepository(): WatchProgressRepository {
  return {
    async getProgress(userId, episodeId) {
      return getWatchProgressStore().progress.get(storeKey(userId, episodeId));
    },
    async saveProgress(record) {
      const key = storeKey(record.userId, record.episodeId);
      const existing = getWatchProgressStore().progress.get(key);
      // Completion is sticky: a later partial write keeps the earlier completion stamp.
      const stored: WatchProgressRecord = {
        userId: record.userId,
        episodeId: record.episodeId,
        positionSeconds: record.positionSeconds,
        completedAt: record.completedAt ?? existing?.completedAt,
        updatedAt: record.updatedAt,
      };

      getWatchProgressStore().progress.set(key, stored);

      return stored;
    },
    async listResumable(userId, { limit }) {
      return Array.from(getWatchProgressStore().progress.values())
        .filter((record) => record.userId === userId && !record.completedAt)
        .sort((a, b) => (a.updatedAt === b.updatedAt ? 0 : a.updatedAt < b.updatedAt ? 1 : -1))
        .slice(0, limit);
    },
    async listHistory(userId, { limit }) {
      return Array.from(getWatchProgressStore().progress.values())
        .filter((record) => record.userId === userId)
        .sort((a, b) => (a.updatedAt === b.updatedAt ? 0 : a.updatedAt < b.updatedAt ? 1 : -1))
        .slice(0, limit);
    },
    async removeProgressByEpisodeIds(userId, episodeIds) {
      const scope = new Set(episodeIds);
      let removed = 0;

      for (const [key, record] of getWatchProgressStore().progress) {
        if (record.userId === userId && scope.has(record.episodeId)) {
          getWatchProgressStore().progress.delete(key);
          removed += 1;
        }
      }

      return removed;
    },
    async clearProgress(userId) {
      let removed = 0;

      for (const [key, record] of getWatchProgressStore().progress) {
        if (record.userId === userId) {
          getWatchProgressStore().progress.delete(key);
          removed += 1;
        }
      }

      return removed;
    },
    async summarizeRange({ since, bucket, episodeIds }) {
      const sinceMs = Date.parse(since);
      const scope = episodeIds ? new Set(episodeIds) : undefined;
      const rows = Array.from(getWatchProgressStore().progress.values()).filter(
        (record) =>
          Date.parse(record.updatedAt) >= sinceMs && (!scope || scope.has(record.episodeId)),
      );

      let watchSeconds = 0;
      let completedRecords = 0;
      const users = new Set<string>();
      const buckets = new Map<string, { records: number; completions: number }>();

      for (const record of rows) {
        watchSeconds += record.positionSeconds;
        users.add(record.userId);

        if (record.completedAt) {
          completedRecords += 1;
        }

        const key = bucketIso(record.updatedAt, bucket);
        const entry = buckets.get(key) ?? { records: 0, completions: 0 };
        entry.records += 1;

        if (record.completedAt) {
          entry.completions += 1;
        }

        buckets.set(key, entry);
      }

      const series = Array.from(buckets.entries())
        .sort((a, b) => (a[0] === b[0] ? 0 : a[0] < b[0] ? -1 : 1))
        .map(([bucketKey, value]) => ({ bucket: bucketKey, ...value }));

      return {
        watchSeconds,
        totalRecords: rows.length,
        completedRecords,
        activeUsers: users.size,
        series,
      };
    },
    async listRetentionCohorts({ limit, episodeIds }) {
      const scope = episodeIds ? new Set(episodeIds) : undefined;
      const rows = Array.from(getWatchProgressStore().progress.values()).filter(
        (record) => !scope || scope.has(record.episodeId),
      );
      const firstWeek = new Map<string, string>();
      const activity = new Set<string>();

      for (const record of rows) {
        const week = startOfWeekIso(record.updatedAt);
        activity.add(storeKey(record.userId, week));

        const current = firstWeek.get(record.userId);
        if (!current || week < current) {
          firstWeek.set(record.userId, week);
        }
      }

      const cohorts = new Map<string, string[]>();

      for (const [userId, week] of firstWeek) {
        const members = cohorts.get(week) ?? [];
        members.push(userId);
        cohorts.set(week, members);
      }

      return Array.from(cohorts.entries())
        .sort((a, b) => (a[0] === b[0] ? 0 : a[0] < b[0] ? 1 : -1))
        .slice(0, limit)
        .map(([weekStart, members]) => {
          const users = members.length;
          const retention = [0, 1, 2, 3].map((offset) => {
            const week = addWeeksIso(weekStart, offset);
            const active = members.filter((userId) => activity.has(storeKey(userId, week))).length;

            return users === 0 ? 0 : Math.round((active / users) * 100);
          }) as WatchRetentionCohort["retention"];

          return { weekStart, users, retention };
        });
    },
    async listMostWatched({ limit, windowDays }) {
      const cutoffMs = Date.now() - windowDays * 24 * 60 * 60 * 1000;
      const stats = new Map<
        string,
        { viewers: Set<string>; completions: number; totalWatchSeconds: number }
      >();

      for (const record of getWatchProgressStore().progress.values()) {
        if (Date.parse(record.updatedAt) < cutoffMs) continue;
        const entry = stats.get(record.episodeId) ?? {
          viewers: new Set<string>(),
          completions: 0,
          totalWatchSeconds: 0,
        };
        entry.viewers.add(record.userId);
        if (record.completedAt) entry.completions += 1;
        entry.totalWatchSeconds += record.positionSeconds;
        stats.set(record.episodeId, entry);
      }

      return Array.from(stats.entries())
        .map(([episodeId, entry]) => ({
          episodeId,
          uniqueViewers: entry.viewers.size,
          completions: entry.completions,
          totalWatchSeconds: entry.totalWatchSeconds,
        }))
        .sort(
          (a, b) =>
            b.uniqueViewers - a.uniqueViewers ||
            b.completions - a.completions ||
            b.totalWatchSeconds - a.totalWatchSeconds ||
            a.episodeId.localeCompare(b.episodeId),
        )
        .slice(0, limit);
    },
  };
}

export function getWatchProgressStore(): WatchProgressStore {
  if (!globalThis.__okkhorWatchProgressStore) {
    globalThis.__okkhorWatchProgressStore = createStore();
  }

  return globalThis.__okkhorWatchProgressStore;
}

export function getMemoryWatchProgressRepository(): WatchProgressRepository {
  if (!globalThis.__okkhorMemoryWatchProgressRepository) {
    globalThis.__okkhorMemoryWatchProgressRepository = createMemoryWatchProgressRepository();
  }

  return globalThis.__okkhorMemoryWatchProgressRepository;
}

export function resetWatchProgressStoreForTesting() {
  globalThis.__okkhorWatchProgressStore = createStore();
  globalThis.__okkhorMemoryWatchProgressRepository = createMemoryWatchProgressRepository();
}

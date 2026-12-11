import type {
  AnalyticsEvent,
  AnalyticsEventCount,
  AnalyticsEventName,
  AnalyticsRepository,
  AnalyticsStore,
  AnalyticsWindow,
} from "@/src/modules/analytics/domain/analytics-types";

declare global {
  var __okkhorAnalyticsStore: AnalyticsStore | undefined;
  var __okkhorMemoryAnalyticsRepository: AnalyticsRepository | undefined;
}

function createStore(): AnalyticsStore {
  return { events: new Map() };
}

/**
 * True when the event's instant falls in the window and it belongs to the window's episode scope.
 * An unscoped window (no `episodeIds`) matches every event; a scoped window matches only events
 * attributed to a listed episode.
 */
function matchesWindow(event: AnalyticsEvent, window: AnalyticsWindow): boolean {
  if (event.occurredAt < window.since || event.occurredAt >= window.until) {
    return false;
  }

  if (!window.episodeIds) {
    return true;
  }

  return event.episodeId !== null && window.episodeIds.includes(event.episodeId);
}

/** Orders tallies by `count` descending, then `name` ascending — a stable dashboard order. */
function compareTallies(left: AnalyticsEventCount, right: AnalyticsEventCount): number {
  if (left.count !== right.count) {
    return right.count - left.count;
  }

  if (left.name === right.name) {
    return 0;
  }

  return left.name < right.name ? -1 : 1;
}

function createMemoryAnalyticsRepository(): AnalyticsRepository {
  return {
    async recordEvent(event) {
      getAnalyticsStore().events.set(event.id, event);
      return event;
    },
    async countEventsByName(window) {
      const tallies = new Map<string, number>();

      for (const event of getAnalyticsStore().events.values()) {
        if (matchesWindow(event, window)) {
          tallies.set(event.name, (tallies.get(event.name) ?? 0) + 1);
        }
      }

      return Array.from(tallies.entries())
        .map(([name, count]) => ({ name: name as AnalyticsEventName, count }))
        .sort(compareTallies);
    },
    async countDistinctSessions(window) {
      const sessions = new Set<string>();

      for (const event of getAnalyticsStore().events.values()) {
        if (matchesWindow(event, window)) {
          sessions.add(event.sessionId);
        }
      }

      return sessions.size;
    },
  };
}

export function getAnalyticsStore(): AnalyticsStore {
  if (!globalThis.__okkhorAnalyticsStore) {
    globalThis.__okkhorAnalyticsStore = createStore();
  }

  return globalThis.__okkhorAnalyticsStore;
}

export function getMemoryAnalyticsRepository(): AnalyticsRepository {
  if (!globalThis.__okkhorMemoryAnalyticsRepository) {
    globalThis.__okkhorMemoryAnalyticsRepository = createMemoryAnalyticsRepository();
  }

  return globalThis.__okkhorMemoryAnalyticsRepository;
}

export function resetAnalyticsStoreForTesting() {
  globalThis.__okkhorAnalyticsStore = createStore();
  globalThis.__okkhorMemoryAnalyticsRepository = createMemoryAnalyticsRepository();
}

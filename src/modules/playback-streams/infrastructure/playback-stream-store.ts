import type {
  PlaybackStreamRecord,
  PlaybackStreamRepository,
  PlaybackStreamStore,
} from "@/src/modules/playback-streams/domain/playback-stream-types";

declare global {
  var __okkhorPlaybackStreamStore: PlaybackStreamStore | undefined;
  var __okkhorMemoryPlaybackStreamRepository: PlaybackStreamRepository | undefined;
}

function getPlaybackStreamStore(): PlaybackStreamStore {
  if (!globalThis.__okkhorPlaybackStreamStore) {
    globalThis.__okkhorPlaybackStreamStore = { streams: new Map() };
  }

  return globalThis.__okkhorPlaybackStreamStore;
}

function isActive(record: PlaybackStreamRecord, staleBefore: string): boolean {
  return record.endedAt === undefined && record.lastHeartbeatAt >= staleBefore;
}

export function getMemoryPlaybackStreamRepository(): PlaybackStreamRepository {
  if (!globalThis.__okkhorMemoryPlaybackStreamRepository) {
    globalThis.__okkhorMemoryPlaybackStreamRepository = {
      async createStream(record) {
        getPlaybackStreamStore().streams.set(record.id, { ...record });
      },
      async admitStream(record, maxConcurrentStreams, staleBefore) {
        // No `await` between the count and the insert, so the store is atomic by construction: a
        // concurrent start cannot interleave and exceed the cap (`D5`).
        const store = getPlaybackStreamStore();
        const active = Array.from(store.streams.values()).filter(
          (existing) => existing.userId === record.userId && isActive(existing, staleBefore),
        );

        if (active.length >= maxConcurrentStreams) {
          return false;
        }

        store.streams.set(record.id, { ...record });
        return true;
      },
      async getStreamById(id) {
        return getPlaybackStreamStore().streams.get(id);
      },
      async touchStream(id, at) {
        const record = getPlaybackStreamStore().streams.get(id);

        if (record && !record.endedAt) {
          record.lastHeartbeatAt = at;
        }
      },
      async endStream(id, at) {
        const record = getPlaybackStreamStore().streams.get(id);

        if (!record || record.endedAt) {
          return false;
        }

        record.endedAt = at;
        return true;
      },
      async listActiveStreams(userId, staleBefore) {
        return Array.from(getPlaybackStreamStore().streams.values())
          .filter((record) => record.userId === userId && isActive(record, staleBefore))
          .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
      },
      async countActiveStreams(userId, staleBefore) {
        return Array.from(getPlaybackStreamStore().streams.values()).filter(
          (record) => record.userId === userId && isActive(record, staleBefore),
        ).length;
      },
      async hasActiveStreamForEpisode(userId, episodeId, staleBefore) {
        return Array.from(getPlaybackStreamStore().streams.values()).some(
          (record) =>
            record.userId === userId &&
            record.episodeId === episodeId &&
            isActive(record, staleBefore),
        );
      },
    };
  }

  return globalThis.__okkhorMemoryPlaybackStreamRepository;
}

export function resetPlaybackStreamStoreForTesting() {
  globalThis.__okkhorPlaybackStreamStore = undefined;
  globalThis.__okkhorMemoryPlaybackStreamRepository = undefined;
}

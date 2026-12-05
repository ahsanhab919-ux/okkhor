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
    };
  }

  return globalThis.__okkhorMemoryPlaybackStreamRepository;
}

export function resetPlaybackStreamStoreForTesting() {
  globalThis.__okkhorPlaybackStreamStore = undefined;
  globalThis.__okkhorMemoryPlaybackStreamRepository = undefined;
}

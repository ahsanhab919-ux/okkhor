import type {
  Episode,
  EpisodeCursor,
  EpisodeRepository,
  EpisodeStore,
} from "@/src/modules/episodes/domain/episode-types";

declare global {
  var __okkhorEpisodeStore: EpisodeStore | undefined;
  var __okkhorMemoryEpisodeRepository: EpisodeRepository | undefined;
}

function createStore(): EpisodeStore {
  return {
    episodes: new Map(),
    publishers: new Map(),
  };
}

/** Orders the published catalog by publish instant, newest first, with `id` breaking ties. */
function compareEpisodesByPublishedDesc(left: Episode, right: Episode): number {
  const leftPublished = left.publishedAt ?? "";
  const rightPublished = right.publishedAt ?? "";

  if (leftPublished !== rightPublished) {
    return leftPublished < rightPublished ? 1 : -1;
  }

  if (left.id === right.id) {
    return 0;
  }

  return left.id < right.id ? 1 : -1;
}

/** Orders the editorial workspace by last edit, newest first, with `id` breaking ties. */
function compareEpisodesByUpdatedDesc(left: Episode, right: Episode): number {
  if (left.updatedAt !== right.updatedAt) {
    return left.updatedAt < right.updatedAt ? 1 : -1;
  }

  if (left.id === right.id) {
    return 0;
  }

  return left.id < right.id ? 1 : -1;
}

function cursorOf(episode: Episode): EpisodeCursor {
  return { publishedAt: episode.publishedAt ?? "", id: episode.id };
}

/** True when the episode sorts strictly after the cursor in `(publishedAt desc, id desc)` order. */
function isAfterCursor(episode: Episode, cursor: EpisodeCursor): boolean {
  const published = episode.publishedAt ?? "";

  if (published !== cursor.publishedAt) {
    return published < cursor.publishedAt;
  }

  return episode.id < cursor.id;
}

function cloneEpisode(episode: Episode): Episode {
  return { ...episode, captionTracks: episode.captionTracks.map((track) => ({ ...track })) };
}

function createMemoryEpisodeRepository(): EpisodeRepository {
  return {
    async listPublishedEpisodes({ limit, cursor }) {
      const published = Array.from(getEpisodeStore().episodes.values())
        .filter((episode) => episode.status === "published")
        .sort(compareEpisodesByPublishedDesc);
      const remaining = cursor ? published.filter((episode) => isAfterCursor(episode, cursor)) : published;
      const episodes = remaining.slice(0, limit).map(cloneEpisode);
      const last = episodes[episodes.length - 1];

      return {
        episodes,
        nextCursor: remaining.length > limit && last ? cursorOf(last) : undefined,
      };
    },
    async listEpisodes() {
      return Array.from(getEpisodeStore().episodes.values())
        .sort(compareEpisodesByUpdatedDesc)
        .map(cloneEpisode);
    },
    async listEpisodesByResearchItemIds(researchItemIds) {
      const scope = new Set(researchItemIds);

      return Array.from(getEpisodeStore().episodes.values())
        .filter((episode) => scope.has(episode.researchItemId))
        .sort(compareEpisodesByPublishedDesc)
        .map(cloneEpisode);
    },
    async getEpisodeById(id) {
      const episode = getEpisodeStore().episodes.get(id);

      return episode ? cloneEpisode(episode) : undefined;
    },
    async getPublishedEpisodeById(id) {
      const episode = getEpisodeStore().episodes.get(id);

      return episode && episode.status === "published" ? cloneEpisode(episode) : undefined;
    },
    async saveEpisode(episode) {
      getEpisodeStore().episodes.set(episode.id, cloneEpisode(episode));
    },
    async updateEpisodeIfUnchanged(episode, expectedUpdatedAt) {
      const existing = getEpisodeStore().episodes.get(episode.id);

      if (!existing || existing.updatedAt !== expectedUpdatedAt) {
        return false;
      }

      getEpisodeStore().episodes.set(episode.id, cloneEpisode(episode));

      return true;
    },
    async isPublisher(userId) {
      return getEpisodeStore().publishers.has(userId);
    },
    async grantPublisher(userId, grantedBy) {
      getEpisodeStore().publishers.set(userId, { grantedBy, grantedAt: new Date().toISOString() });
    },
  };
}

export function getEpisodeStore(): EpisodeStore {
  if (!globalThis.__okkhorEpisodeStore) {
    globalThis.__okkhorEpisodeStore = createStore();
  }

  return globalThis.__okkhorEpisodeStore;
}

export function getMemoryEpisodeRepository(): EpisodeRepository {
  if (!globalThis.__okkhorMemoryEpisodeRepository) {
    globalThis.__okkhorMemoryEpisodeRepository = createMemoryEpisodeRepository();
  }

  return globalThis.__okkhorMemoryEpisodeRepository;
}

export function resetEpisodeStoreForTesting() {
  globalThis.__okkhorEpisodeStore = createStore();
  globalThis.__okkhorMemoryEpisodeRepository = createMemoryEpisodeRepository();
}

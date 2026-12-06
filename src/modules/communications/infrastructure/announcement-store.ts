import type { Announcement, AnnouncementRepository, AnnouncementStore } from "@/src/modules/communications/domain/announcement-types";

declare global {
  var __okkhorAnnouncementStore: AnnouncementStore | undefined;
  var __okkhorMemoryAnnouncementRepository: AnnouncementRepository | undefined;
}

function createStore(): AnnouncementStore {
  return {
    announcements: [],
  };
}

function createMemoryAnnouncementRepository(): AnnouncementRepository {
  return {
    async createAnnouncement(announcement) {
      getAnnouncementStore().announcements.push(announcement);

      return announcement;
    },
    async listAnnouncements() {
      return [...getAnnouncementStore().announcements];
    },
    async getAnnouncementById(id) {
      return getAnnouncementStore().announcements.find((candidate) => candidate.id === id);
    },
    async updateAnnouncementStatus(id, status, updatedAt) {
      const announcement = getAnnouncementStore().announcements.find((candidate) => candidate.id === id);

      if (!announcement) {
        return undefined;
      }

      announcement.status = status;
      announcement.updatedAt = updatedAt;

      return announcement;
    },
  };
}

export function getAnnouncementStore(): AnnouncementStore {
  if (!globalThis.__okkhorAnnouncementStore) {
    globalThis.__okkhorAnnouncementStore = createStore();
  }

  return globalThis.__okkhorAnnouncementStore;
}

export function getMemoryAnnouncementRepository(): AnnouncementRepository {
  if (!globalThis.__okkhorMemoryAnnouncementRepository) {
    globalThis.__okkhorMemoryAnnouncementRepository = createMemoryAnnouncementRepository();
  }

  return globalThis.__okkhorMemoryAnnouncementRepository;
}

export function resetAnnouncementStoreForTesting() {
  globalThis.__okkhorAnnouncementStore = createStore();
  globalThis.__okkhorMemoryAnnouncementRepository = createMemoryAnnouncementRepository();
}

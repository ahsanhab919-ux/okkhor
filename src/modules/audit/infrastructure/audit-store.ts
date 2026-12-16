import type {
  ContentAuditRecord,
  ContentAuditRepository,
  ContentAuditStore,
} from "@/src/modules/audit/domain/audit-types";

declare global {
  var __okkhorContentAuditStore: ContentAuditStore | undefined;
  var __okkhorMemoryContentAuditRepository: ContentAuditRepository | undefined;
}

function createStore(): ContentAuditStore {
  return {
    events: [],
  };
}

/** Orders entries newest-first, with `id` breaking ties — the query contract. */
function compareByCreatedDesc(left: ContentAuditRecord, right: ContentAuditRecord): number {
  if (left.createdAt !== right.createdAt) {
    return left.createdAt < right.createdAt ? 1 : -1;
  }

  if (left.id === right.id) {
    return 0;
  }

  return left.id < right.id ? 1 : -1;
}

function createMemoryContentAuditRepository(): ContentAuditRepository {
  return {
    async append(record) {
      getContentAuditStore().events.push(record);
    },
    async listByEntity(entityType, entityId, limit) {
      return getContentAuditStore()
        .events.filter((event) => event.entityType === entityType && event.entityId === entityId)
        .sort(compareByCreatedDesc)
        .slice(0, limit);
    },
    async listRecent(limit) {
      return [...getContentAuditStore().events].sort(compareByCreatedDesc).slice(0, limit);
    },
  };
}

export function getContentAuditStore(): ContentAuditStore {
  if (!globalThis.__okkhorContentAuditStore) {
    globalThis.__okkhorContentAuditStore = createStore();
  }

  return globalThis.__okkhorContentAuditStore;
}

export function getMemoryContentAuditRepository(): ContentAuditRepository {
  if (!globalThis.__okkhorMemoryContentAuditRepository) {
    globalThis.__okkhorMemoryContentAuditRepository = createMemoryContentAuditRepository();
  }

  return globalThis.__okkhorMemoryContentAuditRepository;
}

export function resetContentAuditStoreForTesting() {
  globalThis.__okkhorContentAuditStore = createStore();
  globalThis.__okkhorMemoryContentAuditRepository = createMemoryContentAuditRepository();
}

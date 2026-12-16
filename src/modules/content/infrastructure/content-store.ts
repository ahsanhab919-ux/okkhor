import { getContentAuditStore } from "@/src/modules/audit/infrastructure/audit-store";
import { isWithinScope } from "@/src/modules/content/domain/content-access";
import {
  compareItemsByPublishedDesc,
  compareItemsBySort,
  getItemCursor,
  isItemAfterCursor,
} from "@/src/modules/content/domain/content-pagination";
import { resolveRemovalKind } from "@/src/modules/content/domain/content-state";
import type { ContentRepository, ContentStatusCount, ContentStore, ResearchItem, TagCount } from "@/src/modules/content/domain/content-types";
import { getEpisodeStore } from "@/src/modules/episodes/infrastructure/episode-store";

declare global {
  var __okkhorContentStore: ContentStore | undefined;
  var __okkhorMemoryContentRepository: ContentRepository | undefined;
}

function createStore(): ContentStore {
  return {
    items: new Map(),
  };
}

/** Orders the authoring view by last edit, newest first, with `id` breaking ties. */
function compareItemsByUpdatedDesc(left: ResearchItem, right: ResearchItem): number {
  if (left.updatedAt !== right.updatedAt) {
    return left.updatedAt < right.updatedAt ? 1 : -1;
  }

  if (left.id === right.id) {
    return 0;
  }

  return left.id < right.id ? 1 : -1;
}

/** Orders topics by popularity, then by tag ascending, matching the SQL `order by count desc, tag asc`. */
function compareTagCounts(left: TagCount, right: TagCount): number {
  if (left.count !== right.count) {
    return right.count - left.count;
  }

  return left.tag < right.tag ? -1 : left.tag > right.tag ? 1 : 0;
}

/** True when the item's title, abstract, or Bangla summary contains `needle` (already lower-cased). */
function matchesContentQuery(item: ResearchItem, needle: string): boolean {
  return (
    item.title.toLowerCase().includes(needle) ||
    item.abstract.toLowerCase().includes(needle) ||
    item.summaryBn.toLowerCase().includes(needle)
  );
}

/**
 * The discipline of each item's published episode, mirroring the repository's join on `episodes`.
 * Only a published episode contributes — an item with none has no discipline.
 */
function publishedDisciplinesByItemId(): Map<string, string> {
  const byItem = new Map<string, string>();

  for (const episode of getEpisodeStore().episodes.values()) {
    if (episode.status === "published" && episode.discipline) {
      byItem.set(episode.researchItemId, episode.discipline);
    }
  }

  return byItem;
}

function createMemoryContentRepository(): ContentRepository {
  return {
    async listPublishedItems({ limit, cursor, query, discipline, sort = "newest" }) {
      const needle = query?.trim().toLowerCase();
      const disciplines = discipline ? publishedDisciplinesByItemId() : undefined;
      const published = Array.from(getContentStore().items.values())
        .filter((item) => item.status === "published")
        .filter((item) => (disciplines ? disciplines.get(item.id) === discipline : true))
        .filter((item) => (needle ? matchesContentQuery(item, needle) : true))
        .sort(compareItemsBySort(sort));
      const remaining = cursor ? published.filter((item) => isItemAfterCursor(item, cursor, sort)) : published;
      const items = remaining.slice(0, limit);
      const last = items[items.length - 1];
      // A title ordering cannot be resumed by the publish-instant keyset.
      const paginable = sort !== "title";

      return {
        items,
        nextCursor: paginable && remaining.length > limit && last ? getItemCursor(last) : undefined,
      };
    },
    async countPublishedItems() {
      return Array.from(getContentStore().items.values()).filter((item) => item.status === "published")
        .length;
    },
    async countPublishedItemsWithSummary() {
      return Array.from(getContentStore().items.values()).filter(
        (item) => item.status === "published" && item.summaryBn.trim().length > 0,
      ).length;
    },
    async listItems(scope) {
      return Array.from(getContentStore().items.values())
        .filter((item) => isWithinScope(scope, item))
        .sort(compareItemsByUpdatedDesc);
    },
    async listItemsByStatus(status, { limit }) {
      return Array.from(getContentStore().items.values())
        .filter((item) => (status === undefined ? true : item.status === status))
        .sort(compareItemsByUpdatedDesc)
        .slice(0, limit);
    },
    async getPublishedItemById(id) {
      const item = getContentStore().items.get(id);

      return item && item.status === "published" ? item : undefined;
    },
    async getPublishedItemsByIds(ids) {
      return ids.flatMap((id) => {
        const item = getContentStore().items.get(id);

        return item && item.status === "published" ? [item] : [];
      });
    },
    async listPublishedItemsByAuthor(authorId, { limit }) {
      return Array.from(getContentStore().items.values())
        .filter((item) => item.status === "published" && item.authorId === authorId)
        .sort(compareItemsByPublishedDesc)
        .slice(0, limit);
    },
    async listDistinctPublishedTags() {
      const counts = new Map<string, number>();

      for (const item of getContentStore().items.values()) {
        if (item.status !== "published") {
          continue;
        }

        for (const tag of item.tags) {
          counts.set(tag, (counts.get(tag) ?? 0) + 1);
        }
      }

      return Array.from(counts, ([tag, count]): TagCount => ({ tag, count })).sort(compareTagCounts);
    },
    async countItemsByStatus() {
      const counts = new Map<ResearchItem["status"], number>();

      for (const item of getContentStore().items.values()) {
        counts.set(item.status, (counts.get(item.status) ?? 0) + 1);
      }

      return Array.from(counts, ([status, count]): ContentStatusCount => ({ status, count }));
    },
    async listItemTagCounts() {
      const counts = new Map<string, number>();

      for (const item of getContentStore().items.values()) {
        for (const tag of item.tags) {
          counts.set(tag, (counts.get(tag) ?? 0) + 1);
        }
      }

      return Array.from(counts, ([tag, count]): TagCount => ({ tag, count })).sort(compareTagCounts);
    },
    async listPublishedItemsByTag(tag, { limit }) {
      return Array.from(getContentStore().items.values())
        .filter((item) => item.status === "published" && item.tags.includes(tag))
        .sort(compareItemsByPublishedDesc)
        .slice(0, limit);
    },
    async getItemById(id) {
      return getContentStore().items.get(id);
    },
    async createItem(item) {
      getContentStore().items.set(item.id, item);
    },
    async updateItemIfUnchanged(item, expectedUpdatedAt, _event, audit) {
      const existing = getContentStore().items.get(item.id);

      if (!existing || existing.updatedAt !== expectedUpdatedAt) {
        return false;
      }

      getContentStore().items.set(item.id, item);

      // The ledger entry commits with the item, mirroring the Postgres transaction: a failed append
      // restores the prior row so the status change and its record never diverge.
      if (audit) {
        try {
          getContentAuditStore().events.push(audit);
        } catch (error) {
          getContentStore().items.set(item.id, existing);
          throw error;
        }
      }

      return true;
    },
    async listExpiredTrash(cutoff) {
      return Array.from(getContentStore().items.values())
        .filter(
          (item) =>
            item.status === "removed" &&
            resolveRemovalKind(item) === "author_trash" &&
            (item.removedAt ?? "") <= cutoff,
        )
        .sort((left, right) => (left.removedAt ?? "").localeCompare(right.removedAt ?? ""));
    },
    async purgeItem(id, cutoff) {
      const store = getContentStore();
      const item = store.items.get(id);

      // Re-apply the purge predicate instead of trusting the worklist: between `listExpiredTrash`
      // listing the item and this call the author may have restored it (status back to `draft`,
      // `removedBy` cleared) or staff escalated it to a permanent takedown. Either way the row no
      // longer qualifies, so a bare delete-by-id would destroy live content.
      if (
        !item ||
        item.status !== "removed" ||
        resolveRemovalKind(item) !== "author_trash" ||
        (item.removedAt ?? "") > cutoff
      ) {
        return false;
      }

      // `episodes_research_item_id_fkey` is `NO ACTION`; the purge must not orphan an episode.
      const referenced = Array.from(getEpisodeStore().episodes.values()).some(
        (episode) => episode.researchItemId === id,
      );

      if (referenced) {
        return false;
      }

      store.items.delete(id);

      return true;
    },
  };
}

export function getContentStore(): ContentStore {
  if (!globalThis.__okkhorContentStore) {
    globalThis.__okkhorContentStore = createStore();
  }

  return globalThis.__okkhorContentStore;
}

export function getMemoryContentRepository(): ContentRepository {
  if (!globalThis.__okkhorMemoryContentRepository) {
    globalThis.__okkhorMemoryContentRepository = createMemoryContentRepository();
  }

  return globalThis.__okkhorMemoryContentRepository;
}

export function resetContentStoreForTesting() {
  globalThis.__okkhorContentStore = createStore();
  globalThis.__okkhorMemoryContentRepository = createMemoryContentRepository();
}

import type { ContentCursor, PublishedItemsSort, ResearchItem } from "@/src/modules/content/domain/content-types";

function publishedKey(item: ResearchItem) {
  return item.publishedAt ?? "";
}

export function getItemCursor(item: ResearchItem): ContentCursor {
  return { publishedAt: publishedKey(item), id: item.id };
}

/**
 * Orders published items newest-first. `publishedAt` is an ISO-8601 UTC string, so a
 * lexicographic comparison is chronological; `id` breaks ties deterministically.
 */
export function compareItemsByPublishedDesc(left: ResearchItem, right: ResearchItem): number {
  const leftPublished = publishedKey(left);
  const rightPublished = publishedKey(right);

  if (leftPublished !== rightPublished) {
    return leftPublished < rightPublished ? 1 : -1;
  }

  if (left.id === right.id) {
    return 0;
  }

  return left.id < right.id ? 1 : -1;
}

/** Orders published items by title, case-insensitively, with `id` breaking ties. */
function compareItemsByTitleAsc(left: ResearchItem, right: ResearchItem): number {
  const leftTitle = left.title.toLowerCase();
  const rightTitle = right.title.toLowerCase();

  if (leftTitle !== rightTitle) {
    return leftTitle < rightTitle ? -1 : 1;
  }

  if (left.id === right.id) {
    return 0;
  }

  return left.id < right.id ? -1 : 1;
}

/** The comparator for a requested ordering — the in-memory mirror of the repository's `ORDER BY`. */
export function compareItemsBySort(
  sort: PublishedItemsSort,
): (left: ResearchItem, right: ResearchItem) => number {
  if (sort === "oldest") {
    return (left, right) => -compareItemsByPublishedDesc(left, right);
  }

  if (sort === "title") {
    return compareItemsByTitleAsc;
  }

  return compareItemsByPublishedDesc;
}

/**
 * True when `item` sorts strictly after `cursor` in the given ordering. A `title` ordering has no
 * keyset (the cursor is a publish-instant pair), so it never advances.
 */
export function isItemAfterCursor(
  item: ResearchItem,
  cursor: ContentCursor,
  sort: PublishedItemsSort = "newest",
): boolean {
  if (sort === "title") {
    return false;
  }

  const itemPublished = publishedKey(item);

  if (sort === "oldest") {
    if (itemPublished !== cursor.publishedAt) {
      return itemPublished > cursor.publishedAt;
    }

    return item.id > cursor.id;
  }

  if (itemPublished !== cursor.publishedAt) {
    return itemPublished < cursor.publishedAt;
  }

  return item.id < cursor.id;
}

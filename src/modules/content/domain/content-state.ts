import type { ResearchItem, ResearchItemStatus } from "@/src/modules/content/domain/content-types";

const AUTHOR_EDITABLE_STATUSES: readonly ResearchItemStatus[] = ["draft", "changes_requested"];
const REVIEWABLE_STATUSES: readonly ResearchItemStatus[] = ["submitted", "under_review"];

/**
 * The author may edit a `draft`, or an item that was sent back with `changes_requested`
 * (which they then resubmit). An item that is `submitted`, `under_review`, or `published` is
 * frozen to the author — a change to a published item goes back through review.
 */
export function canAuthorEdit(status: ResearchItemStatus): boolean {
  return AUTHOR_EDITABLE_STATUSES.includes(status);
}

/** Only a `submitted` or `under_review` item can be reviewed (claimed, published, or sent back). */
export function canReviewStatus(status: ResearchItemStatus): boolean {
  return REVIEWABLE_STATUSES.includes(status);
}

/**
 * Which authority removed an item (spec §5.4). `author_trash` is the creator's own ~30-day window;
 * `staff_takedown` is the permanent, unrecoverable removal of §5.1.
 */
export type RemovalKind = "author_trash" | "staff_takedown";

/**
 * Derives the removal kind instead of storing it. Staff cannot author (D5), so `removedBy` names the
 * creator exactly when the creator trashed their own item — which makes the field redundant with data
 * the row already carries, and keeps the purge query and the restore guard reading one expression.
 */
export function resolveRemovalKind(
  item: Pick<ResearchItem, "removedBy" | "authorId">,
): RemovalKind | undefined {
  if (!item.removedBy) {
    return undefined;
  }

  return item.removedBy === item.authorId ? "author_trash" : "staff_takedown";
}

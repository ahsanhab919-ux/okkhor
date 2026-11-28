import type { ResearchItemStatus } from "@/src/modules/content/domain/content-types";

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

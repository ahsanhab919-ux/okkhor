import type { EpisodeStatus } from "@/src/modules/episodes/domain/episode-types";

const EDITABLE_STATUSES: readonly EpisodeStatus[] = ["draft", "changes_requested"];
const REVIEWABLE_STATUSES: readonly EpisodeStatus[] = ["submitted", "under_review"];

/**
 * Staff may edit a `draft`, or an episode sent back with `changes_requested` (which they then
 * resubmit). A `submitted`, `under_review`, or `published` episode is frozen — a change to a
 * published episode goes back through review.
 */
export function canEditEpisode(status: EpisodeStatus): boolean {
  return EDITABLE_STATUSES.includes(status);
}

/** Only a `submitted` or `under_review` episode can be reviewed (claimed, published, or sent back). */
export function canReviewEpisode(status: EpisodeStatus): boolean {
  return REVIEWABLE_STATUSES.includes(status);
}

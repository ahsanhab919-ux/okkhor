import type { Episode, EpisodeStatus } from "@/src/modules/episodes/domain/episode-types";

const EDITABLE_STATUSES: readonly EpisodeStatus[] = ["draft", "changes_requested"];
const REVIEWABLE_STATUSES: readonly EpisodeStatus[] = ["submitted", "under_review"];

/**
 * Staff may edit a `draft`, or an episode sent back with `changes_requested` (which they then
 * resubmit). A `submitted`, `under_review`, or `published` episode is frozen — a change to a
 * published episode goes back through review. A `removed` episode is terminal and never editable.
 */
export function canEditEpisode(status: EpisodeStatus): boolean {
  return EDITABLE_STATUSES.includes(status);
}

/** Only a `submitted` or `under_review` episode can be reviewed (claimed, published, or sent back). */
export function canReviewEpisode(status: EpisodeStatus): boolean {
  return REVIEWABLE_STATUSES.includes(status);
}

/**
 * Whether an owner may publish an episode in this status: any live status except `published`
 * (already live) and `removed` (a takedown is terminal). An owner publishes their own draft,
 * resubmission, or submission directly; an administrator publishes through the review path.
 */
export function canPublishFromStatus(status: EpisodeStatus): boolean {
  return status !== "published" && status !== "removed";
}

/**
 * The publish-blocking gaps on an episode — the fields an author must complete before their episode
 * can go live. An empty array means the episode is ready to publish. The `approvedBy`, `publishedAt`,
 * and `reviewedAt` stamps, and the derived video provider/reference, are filled by the publish use
 * case itself, so they are not authoring requirements.
 */
export function missingPublishRequirements(
  episode: Pick<Episode, "videoAssetId" | "durationSeconds" | "discipline" | "notesEn" | "notesBn">,
): string[] {
  const missing: string[] = [];

  if (!episode.videoAssetId) missing.push("video");
  if (episode.durationSeconds === undefined) missing.push("duration");
  if (!episode.discipline) missing.push("discipline");
  if (!episode.notesEn) missing.push("English notes");
  if (!episode.notesBn) missing.push("Bangla notes");

  return missing;
}

/**
 * Which authority removed an episode (spec §5.4). `author_trash` is the creator's own ~30-day
 * window; `staff_takedown` is the permanent, unrecoverable removal of §5.1.
 */
export type EpisodeRemovalKind = "author_trash" | "staff_takedown";

/**
 * Derives the removal kind instead of storing it. Staff never author an episode (D5), so `removedBy`
 * names the creator exactly when the creator trashed their own episode — which keeps the purge query
 * and the restore guard reading one expression.
 */
export function resolveEpisodeRemovalKind(
  episode: Pick<Episode, "removedBy" | "authorId">,
): EpisodeRemovalKind | undefined {
  if (!episode.removedBy) {
    return undefined;
  }

  return episode.removedBy === episode.authorId ? "author_trash" : "staff_takedown";
}

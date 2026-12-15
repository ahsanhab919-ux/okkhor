import { resolveRemovalKind } from "@/src/modules/content/domain/content-state";
import type { ContentRepository, ResearchItem } from "@/src/modules/content/domain/content-types";
import { getContentRepository } from "@/src/modules/content/infrastructure/content-repository";

import type { RecurringJob } from "./recurring-job-runner";

/**
 * The creator-trash purge (spec §5.4): the second half of "yes, ~30-day window, then purge". It owns
 * cadence only, like the transcode drain and the QoE rollup — the retention rule is
 * `resolveRemovalKind` plus a cutoff, and the deletion belongs to the repository, which is the layer
 * that can see the `episodes` foreign key.
 */

/** Six hours: a purge is housekeeping, not a user-visible transition, so it can be lazy. */
export const CONTENT_TRASH_PURGE_TICK_MS = 6 * 60 * 60 * 1000;

/** The window a creator has to change their mind (spec §5.4). */
export const CONTENT_TRASH_RETENTION_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

export type ContentTrashPurgeDeps = {
  /** The content repository; defaults to the env-selected one. */
  repository?: ContentRepository;
  /** The clock, injectable so a test can age a takedown without waiting 30 days. */
  now?: () => Date;
};

/** The `removed_at` below which a takedown is out of window, as an ISO instant. */
function purgeCutoff(now: Date): string {
  return new Date(now.getTime() - CONTENT_TRASH_RETENTION_DAYS * DAY_MS).toISOString();
}

/**
 * Purges every author-trashed item whose window has elapsed, returning how many were deleted. A
 * staff takedown is never purged, and an item a published episode still references is skipped by the
 * repository — so the count can be lower than the worklist, which is the intended behaviour, not an
 * error.
 */
export async function runContentTrashPurge(deps: ContentTrashPurgeDeps = {}): Promise<number> {
  const repository = deps.repository ?? getContentRepository();
  const now = deps.now ? deps.now() : new Date();
  const cutoff = purgeCutoff(now);
  const expired: ResearchItem[] = await repository.listExpiredTrash(cutoff);
  let purged = 0;

  for (const item of expired) {
    // Re-derived here as well as in the query: the rule is the domain function's, not a SQL detail.
    if (resolveRemovalKind(item) !== "author_trash") {
      continue;
    }

    // The cutoff rides along so the delete re-checks the retention predicate itself: the worklist
    // was read a moment ago, and an item the author restored (or re-trashed into the window) in the
    // gap must not be destroyed on stale evidence.
    if (await repository.purgeItem(item.id, cutoff)) {
      purged += 1;
    }
  }

  return purged;
}

/** The scheduled wiring: the creator-trash purge, at its own cadence. */
export function createContentTrashPurgeRecurringJob(): RecurringJob {
  return {
    name: "content-trash-purge",
    intervalMs: CONTENT_TRASH_PURGE_TICK_MS,
    run: () => runContentTrashPurge(),
  };
}

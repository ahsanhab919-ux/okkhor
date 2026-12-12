import { resolveEpisodeRemovalKind } from "@/src/modules/episodes/domain/episode-state";
import type { Episode, EpisodeRepository } from "@/src/modules/episodes/domain/episode-types";
import { getEpisodeRepository } from "@/src/modules/episodes/infrastructure/episode-repository";

import type { RecurringJob } from "./recurring-job-runner";

const DAY_MS = 24 * 60 * 60 * 1000;

/** The purge cadence: twice a day is ample for a 30-day retention window. */
export const EPISODE_TRASH_PURGE_TICK_MS = 6 * 60 * 60 * 1000;

/** The creator-trash retention window (spec §5.4): ~30 days, then the row is purged. */
export const EPISODE_TRASH_RETENTION_DAYS = 30;

export type EpisodeTrashPurgeDeps = {
  /** The episode repository; defaults to the env-selected one. */
  repository?: EpisodeRepository;
  /** The clock, injectable so a test can age a removal without waiting 30 days. */
  now?: () => Date;
};

/** The `removed_at` below which a removal is out of window, as an ISO instant. */
function purgeCutoff(now: Date): string {
  return new Date(now.getTime() - EPISODE_TRASH_RETENTION_DAYS * DAY_MS).toISOString();
}

/**
 * Purges every author-removed episode whose window has elapsed, returning how many were deleted. A
 * staff takedown is never purged. The episode half has no referential guard to respect, so the count
 * equals the worklist unless a concurrent delete intervened.
 */
export async function runEpisodeTrashPurge(deps: EpisodeTrashPurgeDeps = {}): Promise<number> {
  const repository = deps.repository ?? getEpisodeRepository();
  const now = deps.now ? deps.now() : new Date();
  const expired: Episode[] = await repository.listExpiredTrash(purgeCutoff(now));
  let purged = 0;

  for (const episode of expired) {
    // Re-derived here as well as in the query: the rule is the domain function's, not a SQL detail.
    if (resolveEpisodeRemovalKind(episode) !== "author_trash") {
      continue;
    }

    if (await repository.purgeEpisode(episode.id)) {
      purged += 1;
    }
  }

  return purged;
}

/** The scheduled wiring: the creator-trash purge, at its own cadence. */
export function createEpisodeTrashPurgeRecurringJob(): RecurringJob {
  return {
    name: "episode-trash-purge",
    intervalMs: EPISODE_TRASH_PURGE_TICK_MS,
    run: () => runEpisodeTrashPurge(),
  };
}

import { ZodError } from "zod";

import { getEventPublisher, userChannel } from "@/src/modules/platform/infrastructure/redis-pubsub";
import { WatchProgressError } from "@/src/modules/watch-progress/domain/watch-progress-errors";
import {
  recordWatchProgressSchema,
  removeWatchProgressQuerySchema,
  type RemoveWatchProgressQuery,
} from "@/src/modules/watch-progress/domain/watch-progress-schemas";
import type {
  ListResumableOptions,
  MostWatchedEpisodeStat,
  RecordWatchProgressInput,
  SummarizeWatchRangeOptions,
  WatchProgressActor,
  WatchProgressRecord,
  WatchRangeSummary,
  WatchRetentionCohort,
} from "@/src/modules/watch-progress/domain/watch-progress-types";
import { getWatchProgressRepository } from "@/src/modules/watch-progress/infrastructure/watch-progress-repository";

export const DEFAULT_RESUMABLE_LIMIT = 20;
export const MAX_RESUMABLE_LIMIT = 50;
export const DEFAULT_RETENTION_COHORTS = 3;

function parseWatchProgressSchema<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (error) {
    if (error instanceof ZodError) {
      const detail = error.issues[0]?.message || "Watch progress request failed validation.";
      throw new WatchProgressError(detail, "WATCH_PROGRESS_VALIDATION_FAILED", 400);
    }

    throw error;
  }
}

function normalizeLimit(limit?: number, fallback = DEFAULT_RESUMABLE_LIMIT) {
  if (!limit || !Number.isFinite(limit) || limit <= 0) {
    return fallback;
  }

  return Math.min(Math.floor(limit), MAX_RESUMABLE_LIMIT);
}

/** Validates a telemetry payload, converting a schema failure into a 400. */
export function parseRecordWatchProgressInput(input: unknown): RecordWatchProgressInput {
  return parseWatchProgressSchema(recordWatchProgressSchema, input);
}

/**
 * Records the acting member's progress on an episode. The write is an idempotent upsert on
 * `(userId, episodeId)`; completion, once set, is sticky so a later partial write never clears it.
 * A best-effort `watch-progress` hint is published to the member's other devices (§4.6).
 */
export async function recordWatchProgress(
  actor: WatchProgressActor,
  input: RecordWatchProgressInput,
): Promise<WatchProgressRecord> {
  const parsed = parseRecordWatchProgressInput(input);
  const now = new Date().toISOString();

  const record = await getWatchProgressRepository().saveProgress({
    userId: actor.id,
    episodeId: parsed.episodeId,
    positionSeconds: Math.round(parsed.positionSeconds),
    completedAt: parsed.completed ? now : undefined,
    updatedAt: now,
  });

  // The stream is best-effort: a transport failure must never fail an otherwise-successful write.
  await getEventPublisher()
    .publish(userChannel(actor.id), {
      type: "watch-progress",
      payload: {
        episodeId: record.episodeId,
        positionSeconds: record.positionSeconds,
        completedAt: record.completedAt,
      },
      occurredAt: record.updatedAt,
    })
    .catch(() => {});

  return record;
}

/** The acting member's account-backed resume state for one episode. */
export async function getWatchProgress(
  actor: WatchProgressActor,
  episodeId: string,
): Promise<WatchProgressRecord | undefined> {
  return getWatchProgressRepository().getProgress(actor.id, episodeId);
}

/** The acting member's unfinished titles, most-recently-watched first. */
export async function listResumableWatchProgress(
  actor: WatchProgressActor,
  input: { limit?: number } = {},
): Promise<WatchProgressRecord[]> {
  const options: ListResumableOptions = { limit: normalizeLimit(input.limit) };

  return getWatchProgressRepository().listResumable(actor.id, options);
}

/** All of the acting member's watched titles (in-progress and completed), most-recently-watched first. */
export async function listWatchHistory(
  actor: WatchProgressActor,
  input: { limit?: number } = {},
): Promise<WatchProgressRecord[]> {
  const options: ListResumableOptions = { limit: normalizeLimit(input.limit) };

  return getWatchProgressRepository().listHistory(actor.id, options);
}

/** Validates a history-removal query, converting a schema failure into a 400. */
export function parseRemoveWatchProgressQuery(input: unknown): RemoveWatchProgressQuery {
  return parseWatchProgressSchema(removeWatchProgressQuerySchema, input);
}

/**
 * Removes the acting member's history for the given episodes. The service takes **episode ids, not an
 * item id** — the item-to-episodes resolution stays at the composition root, exactly as the existing
 * `POST` composes `getPublishedEpisode`. Returns how many rows were removed.
 */
export async function removeWatchProgress(
  actor: WatchProgressActor,
  input: { episodeIds: string[] },
): Promise<number> {
  return getWatchProgressRepository().removeProgressByEpisodeIds(actor.id, input.episodeIds);
}

/** Clears every row of the acting member's watch history, returning how many were removed. */
export async function clearWatchProgress(actor: WatchProgressActor): Promise<number> {
  return getWatchProgressRepository().clearProgress(actor.id);
}

/** Platform-wide watch rollup for one Analytics range preset. */
export async function summarizeWatchRange(
  options: SummarizeWatchRangeOptions,
): Promise<WatchRangeSummary> {
  return getWatchProgressRepository().summarizeRange(options);
}

/** Weekly return-rate cohorts for the Analytics retention table; optionally scoped to episodes. */
export async function listWatchRetentionCohorts(
  input: { limit?: number; episodeIds?: string[] } = {},
): Promise<WatchRetentionCohort[]> {
  return getWatchProgressRepository().listRetentionCohorts({
    limit: normalizeLimit(input.limit, DEFAULT_RETENTION_COHORTS),
    episodeIds: input.episodeIds,
  });
}

/** Public aggregate of most-watched episodes over a rolling window (unique viewers → completions → watch seconds). */
export async function listMostWatchedEpisodes(
  input: { limit?: number; windowDays?: number } = {},
): Promise<MostWatchedEpisodeStat[]> {
  const limit = normalizeLimit(input.limit, 10);
  const windowDays =
    input.windowDays && Number.isFinite(input.windowDays) && input.windowDays > 0
      ? Math.min(Math.floor(input.windowDays), 365)
      : 30;

  return getWatchProgressRepository().listMostWatched({ limit, windowDays });
}
